"""Task 5: OCR for images and scanned PDFs, optional transcripts."""

from __future__ import annotations

import asyncio
import json
import shutil
import threading
import time
import uuid
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.context import ToolContext
from app.db.models import Document, DocumentStatus
from app.ingestion import ocr
from app.ingestion.extractors.media import (
    MediaExtractor,
    TranscriptSegment,
    format_timestamp,
)
from app.ingestion.extractors.text_doc import TextDocExtractor
from app.ingestion.registry import ExtractorRegistry
from app.ingestion.worker import Worker
from app.search.embeddings import FakeEmbedder
from app.search.vector_store import PgVectorStore
from app.storage.base import ObjectStorage
from tests import test_ingestion as _shared
from tests.fixtures import make_pdf, make_scanned_pdf, make_text_image, make_wav
from tests.test_ingestion import db_fetch, drain, upload
from tests.test_text_extraction import chunk_rows, doc_row, loc

_clean_database = _shared._clean_database
maker = _shared.maker
storage = _shared.storage
tenant = _shared.tenant
captured_logs = _shared.captured_logs

needs_tesseract = pytest.mark.skipif(
    shutil.which("tesseract") is None, reason="tesseract binary is not installed"
)
needs_poppler = pytest.mark.skipif(
    shutil.which("pdftoppm") is None, reason="poppler (pdftoppm) is not installed"
)


def make_ctx(settings: Settings) -> ToolContext:
    return ToolContext(
        tenant_id=uuid.uuid4(),
        request_id="req-test",
        db=None,  # type: ignore[arg-type]
        settings=settings,
    )


class FakeTranscriber:
    def __init__(self, segments: list[TranscriptSegment]) -> None:
        self.segments = segments
        self.calls = 0

    def transcribe(self, data: bytes, ext: str, cancel: threading.Event) -> list[TranscriptSegment]:
        self.calls += 1
        return self.segments


def media_worker(
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    transcriber: Any = None,
) -> Worker:
    registry = ExtractorRegistry()
    registry.register(TextDocExtractor())
    registry.register(MediaExtractor(transcriber=transcriber))
    return Worker(
        sessionmaker=maker,
        storage=storage,
        settings=settings,
        registry=registry,
        worker_id="w-media",
        embedder=FakeEmbedder(),
        vector_store=PgVectorStore(),
    )


async def ingest(
    client: httpx.AsyncClient,
    worker: Worker,
    key: str,
    data: bytes,
    filename: str,
    mime: str,
) -> uuid.UUID:
    r = await upload(client, key, data, filename=filename, mime=mime)
    assert r.status_code in (200, 202), r.text
    await drain(worker)
    return uuid.UUID(r.json()["id"])


# --- images --------------------------------------------------------------------------


@needs_tesseract
async def test_image_text_is_ocrd_with_page_provenance(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = media_worker(maker, storage, settings)
    png = make_text_image("Senior Python Engineer")
    doc_id = await ingest(client, worker, key, png, "jd.png", "image/png")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED"
    rows = await chunk_rows(database_url, doc_id)
    assert rows
    assert "python" in " ".join(r["text"] for r in rows).lower()
    assert all(loc(r) == {"page_number": 1} for r in rows)


@needs_tesseract
async def test_image_without_text_is_metadata_only(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = media_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, make_text_image(None), "blank.png", "image/png")
    doc = await doc_row(database_url, doc_id)
    assert (doc["status"], doc["status_detail"]) == ("METADATA_ONLY", "No text found in image")
    assert await chunk_rows(database_url, doc_id) == []


async def test_image_decompression_bomb_is_metadata_only(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    small_cap = settings.model_copy(update={"max_image_pixels": 100_000})
    worker = media_worker(maker, storage, small_cap)
    png = make_text_image(None, size=(1000, 1000))  # 1,000,000 px, tiny on disk
    doc_id = await ingest(client, worker, key, png, "bomb.png", "image/png")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "METADATA_ONLY"
    assert "pixel" in doc["status_detail"]
    assert await chunk_rows(database_url, doc_id) == []


def test_size_check_happens_before_decoding(monkeypatch: pytest.MonkeyPatch) -> None:
    from PIL import Image

    def boom(self: Any) -> None:
        raise AssertionError("pixels were decoded before the size check")

    data = make_text_image(None, size=(500, 500))
    monkeypatch.setattr(Image.Image, "load", boom)
    with pytest.raises(ocr.ImageTooLargeError):
        ocr.ocr_image_text(data, max_pixels=1000, deadline=time.monotonic() + 5)


def test_pixel_guard_does_not_change_global_pillow_limit() -> None:
    from PIL import Image

    before = Image.MAX_IMAGE_PIXELS
    with pytest.raises(ocr.ImageTooLargeError):
        ocr.ocr_image_text(
            make_text_image(None, size=(500, 500)), max_pixels=1000, deadline=time.monotonic() + 5
        )
    assert before == Image.MAX_IMAGE_PIXELS


async def test_unreadable_image_is_metadata_only(settings: Settings) -> None:
    result = await _extract_image(settings, b"\x89PNG\r\n\x1a\n" + b"junk" * 10)
    assert result.status is DocumentStatus.METADATA_ONLY
    assert result.detail == "Image could not be read"


async def _extract_image(settings: Settings, data: bytes) -> Any:
    doc = Document(modality="image", doc_metadata={})
    ctx = make_ctx(settings)
    return await MediaExtractor().extract(ctx, doc, data)


# --- scanned PDFs --------------------------------------------------------------------


@needs_tesseract
@needs_poppler
async def test_scanned_pdf_pages_are_ocrd_per_page(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = media_worker(maker, storage, settings)
    pdf = make_scanned_pdf(["Senior Python Engineer", "Kubernetes experience required"])
    doc_id = await ingest(client, worker, key, pdf, "scan.pdf", "application/pdf")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED"
    by_page = {
        loc(r)["page_number"]: r["text"].lower() for r in await chunk_rows(database_url, doc_id)
    }
    assert "python" in by_page[1]
    assert "kubernetes" in by_page[2]
    assert json.loads(doc["metadata"])["needs_ocr_pages"] == [1, 2]


@needs_tesseract
@needs_poppler
async def test_only_pages_without_a_text_layer_are_ocrd(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    from app.ingestion.ocr import ocr_pages

    rendered: list[int] = []
    real = ocr.render_page

    def spy(pdf_path: str, page: int, **kw: Any) -> Any:
        rendered.append(page)
        return real(pdf_path, page, **kw)

    monkeypatch.setattr(ocr, "render_page", spy)
    ctx = make_ctx(settings)
    chunks = await ocr_pages(
        ctx, Document(), make_scanned_pdf(["Senior Python Engineer", "Second page words"]), [2]
    )
    assert rendered == [2]
    assert {c.locator["page_number"] for c in chunks} == {2}


@needs_tesseract
@needs_poppler
async def test_mixed_pdf_text_layer_and_ocr_are_merged_in_page_order() -> None:
    # Page 1 typed (text layer), page 2 scanned: build via the real extractor.
    import io

    from pypdf import PdfReader, PdfWriter

    typed = PdfReader(io.BytesIO(make_pdf(["Typed first page words"])))
    scanned = PdfReader(io.BytesIO(make_scanned_pdf(["Senior Python Engineer"])))
    writer = PdfWriter()
    writer.add_page(typed.pages[0])
    writer.add_page(scanned.pages[0])
    out = io.BytesIO()
    writer.write(out)
    settings = Settings(_env_file=None, embedder="fake")  # type: ignore[call-arg]
    ctx = make_ctx(settings)
    doc = Document(modality="pdf", doc_metadata={"detected_mime": "application/pdf"})
    result = await TextDocExtractor().extract(ctx, doc, out.getvalue())
    assert result.status is DocumentStatus.INDEXED
    assert [c.locator["page_number"] for c in result.chunks] == [1, 2]
    assert "python" in result.chunks[1].text.lower()
    assert result.metadata["needs_ocr_pages"] == [2]


async def test_ocr_respects_the_page_cap(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    rendered: list[int] = []

    def fake_render(pdf_path: str, page: int, **kw: Any) -> Any:
        rendered.append(page)
        return None

    monkeypatch.setattr(ocr, "render_page", fake_render)
    capped = settings.model_copy(update={"max_pdf_pages": 3})
    ctx = make_ctx(capped)
    assert await ocr.ocr_pages(ctx, Document(), b"%PDF", [1, 2, 3, 4, 5]) == []
    assert rendered == [1, 2, 3]


async def test_missing_tesseract_leaves_pdf_metadata_only(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    monkeypatch.setattr(ocr.shutil, "which", lambda name: None)
    ctx = make_ctx(settings)
    assert await ocr.ocr_pages(ctx, Document(), b"%PDF", [1]) == []

    result = await _extract_image(settings, make_text_image(None))
    assert result.status is DocumentStatus.METADATA_ONLY
    assert result.detail == "OCR is not available"


# --- timeouts ------------------------------------------------------------------------


async def test_ocr_past_the_deadline_raises_timeout(settings: Settings) -> None:
    with pytest.raises(TimeoutError):
        ocr.ocr_image_text(
            make_text_image("Senior Python Engineer"),
            max_pixels=10_000_000,
            deadline=time.monotonic() - 1,
        )


async def test_slow_ocr_goes_down_the_retry_path(
    client: httpx.AsyncClient,
    database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant

    def slow(data: bytes, **kw: Any) -> str:
        time.sleep(1.5)
        return "never used"

    monkeypatch.setattr(ocr, "ocr_image_text", slow)
    fast = settings.model_copy(update={"extraction_timeout_seconds": 0.2})
    worker = media_worker(maker, storage, fast)
    await upload(client, key, make_text_image("Senior Python Engineer"), mime="image/png")
    started = time.monotonic()
    assert await worker.run_once() is True
    assert time.monotonic() - started < 1.2
    rows = await db_fetch(database_url, "SELECT status, last_error FROM ingestion_jobs")
    assert (rows[0]["status"], rows[0]["last_error"]) == ("failed", "TimeoutError")
    assert await db_fetch(database_url, "SELECT id FROM content_chunks") == []


# --- audio / video -------------------------------------------------------------------


async def test_audio_with_transcripts_disabled_is_metadata_only(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    assert settings.transcripts_enabled is False
    fake = FakeTranscriber([TranscriptSegment(0, 2, "Hello there")])
    worker = media_worker(maker, storage, settings, transcriber=fake)
    doc_id = await ingest(client, worker, key, make_wav(), "call.wav", "audio/wav")
    doc = await doc_row(database_url, doc_id)
    assert (doc["status"], doc["status_detail"]) == (
        "METADATA_ONLY",
        "Transcription is not enabled",
    )
    assert fake.calls == 0


async def test_enabled_without_the_extra_installed_is_metadata_only(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    import app.ingestion.extractors.media as media

    monkeypatch.setattr(media, "faster_whisper_available", lambda: False)
    on = settings.model_copy(update={"transcripts_enabled": True})
    doc = Document(modality="audio", doc_metadata={})
    ctx = make_ctx(on)
    result = await MediaExtractor().extract(ctx, doc, make_wav())
    assert result.status is DocumentStatus.METADATA_ONLY
    assert result.detail == "Transcription is not enabled"


async def test_fake_transcriber_yields_timestamped_chunks(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    on = settings.model_copy(update={"transcripts_enabled": True, "chunk_max_words": 6})
    fake = FakeTranscriber(
        [
            TranscriptSegment(0.0, 4.0, "We need a senior engineer."),
            TranscriptSegment(4.0, 9.0, "Python and Kubernetes are required."),
            TranscriptSegment(75.4, 80.0, "The role is remote friendly."),
        ]
    )
    worker = media_worker(maker, storage, on, transcriber=fake)
    doc_id = await ingest(client, worker, key, make_wav(), "call.wav", "audio/wav")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED"
    rows = await chunk_rows(database_url, doc_id)
    assert [loc(r) for r in rows] == [
        {"timestamp": "00:00"},
        {"timestamp": "00:04"},
        {"timestamp": "01:15"},
    ]
    assert "Kubernetes" in rows[1]["text"]


async def test_video_is_transcribed_too_and_empty_transcript_is_metadata_only(
    settings: Settings,
) -> None:
    on = settings.model_copy(update={"transcripts_enabled": True})
    ctx = make_ctx(on)
    doc = Document(modality="video", doc_metadata={"ext": ".mp4"})
    ok = await MediaExtractor(FakeTranscriber([TranscriptSegment(1, 2, "Hi team")])).extract(
        ctx, doc, b"x"
    )
    assert ok.status is DocumentStatus.INDEXED
    assert ok.chunks[0].locator == {"timestamp": "00:01"}
    empty = await MediaExtractor(FakeTranscriber([])).extract(ctx, doc, b"x")
    assert empty.status is DocumentStatus.METADATA_ONLY
    assert empty.detail == "No speech found in media"


def test_format_timestamp() -> None:
    assert [format_timestamp(s) for s in (0, 4.9, 59.99, 60, 75.4, 3725)] == [
        "00:00",
        "00:04",
        "00:59",
        "01:00",
        "01:15",
        "62:05",
    ]


async def test_transcription_timeout_cancels_the_thread(settings: Settings) -> None:
    seen = threading.Event()

    class Slow:
        def transcribe(
            self, data: bytes, ext: str, cancel: threading.Event
        ) -> list[TranscriptSegment]:
            if cancel.wait(5):  # bounded: a regression fails instead of hanging
                seen.set()
            return []

    on = settings.model_copy(update={"transcripts_enabled": True})
    ctx = make_ctx(on)
    doc = Document(modality="audio", doc_metadata={})
    with pytest.raises(TimeoutError):
        async with asyncio.timeout(0.2):
            await MediaExtractor(Slow()).extract(ctx, doc, b"x")
    await asyncio.sleep(0.2)
    assert seen.is_set()


# --- logs and packaging ----------------------------------------------------------------


@needs_tesseract
async def test_media_logs_never_contain_text_or_filename(
    client: httpx.AsyncClient,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
    captured_logs: Any,
) -> None:
    _, key = tenant
    worker = media_worker(maker, storage, settings)
    await ingest(
        client,
        worker,
        key,
        make_text_image("Senior Python Engineer"),
        "secret-name.png",
        "image/png",
    )
    logs = captured_logs.getvalue().lower()
    assert "secret-name" not in logs
    assert "senior python" not in logs


def test_extractor_package_registers_media() -> None:
    import app.ingestion.extractors  # noqa: F401
    from app.ingestion.classifier import Classification
    from app.ingestion.registry import default_registry, route

    for modality in ("image", "audio", "video"):
        c = Classification(modality=modality, mime="x/y", ext="")  # type: ignore[arg-type]
        assert isinstance(route(c), MediaExtractor), default_registry


def test_dockerfile_and_ci_install_ocr_binaries() -> None:
    from tests.conftest import PROJECT_ROOT

    dockerfile = (PROJECT_ROOT / "Dockerfile").read_text()
    assert "tesseract-ocr" in dockerfile and "poppler-utils" in dockerfile
    assert "--no-install-recommends" in dockerfile
    ci = (PROJECT_ROOT.parent / ".github/workflows/fit-engine-ci.yml").read_text()
    assert "tesseract-ocr" in ci and "poppler-utils" in ci


def test_transcripts_extra_is_pinned_and_optional() -> None:
    import tomllib

    from tests.conftest import PROJECT_ROOT

    cfg = tomllib.loads((PROJECT_ROOT / "pyproject.toml").read_text())
    extra = cfg["project"]["optional-dependencies"]["transcripts"]
    assert extra and all("==" in e for e in extra)
    assert not any("faster-whisper" in d for d in cfg["project"]["dependencies"])
    assert "faster-whisper" not in (PROJECT_ROOT / "requirements.lock").read_text()


# --- bounded pdftoppm ---------------------------------------------------------------


def _fake_pdftoppm(tmp_path: Any, script: str) -> str:
    exe = tmp_path / "pdftoppm"
    exe.write_text("#!/bin/sh\n" + script)
    exe.chmod(0o755)
    return str(exe)


def test_pdftoppm_is_killed_at_the_deadline(monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> None:
    marker = tmp_path / "survived"
    exe = _fake_pdftoppm(tmp_path, f"sleep 5\ntouch {marker}\n")
    monkeypatch.setattr(ocr.shutil, "which", lambda name: exe)
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        ocr.render_page(
            "/nonexistent.pdf",
            1,
            max_side_px=100,
            deadline=time.monotonic() + 0.3,
            max_pixels=1_000_000,
        )
    assert time.monotonic() - started < 2
    time.sleep(0.2)
    assert not marker.exists()


def test_pdftoppm_failure_skips_the_page(monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> None:
    exe = _fake_pdftoppm(tmp_path, "exit 1\n")
    monkeypatch.setattr(ocr.shutil, "which", lambda name: exe)
    assert (
        ocr.render_page(
            "/x.pdf", 1, max_side_px=100, deadline=time.monotonic() + 5, max_pixels=10**6
        )
        is None
    )


async def test_pdf_is_written_once_and_cleaned_up(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    paths: list[str] = []

    def fake_render(pdf_path: str, page: int, **kw: Any) -> Any:
        import os

        assert os.path.exists(pdf_path)
        paths.append(pdf_path)

    monkeypatch.setattr(ocr, "render_page", fake_render)
    await ocr.ocr_pages(make_ctx(settings), Document(), b"%PDF-1.4 x", [1, 2, 3])
    import os

    assert len(set(paths)) == 1 and len(paths) == 3
    assert not await asyncio.to_thread(os.path.exists, paths[0])


async def test_tesseract_error_skips_the_page_not_the_document(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    import pytesseract
    from PIL import Image

    calls = {"n": 0}

    def flaky(img: Any, **kw: Any) -> str:
        calls["n"] += 1
        if calls["n"] == 1:
            raise pytesseract.TesseractError(1, "bad page")
        return "Senior Python Engineer"

    monkeypatch.setattr(pytesseract, "image_to_string", flaky)
    monkeypatch.setattr(ocr, "tesseract_available", lambda: True)
    monkeypatch.setattr(ocr, "render_page", lambda *a, **k: Image.new("RGB", (10, 10), "white"))
    chunks = await ocr.ocr_pages(make_ctx(settings), Document(), b"%PDF-1.4 x", [1, 2])
    assert [c.locator["page_number"] for c in chunks] == [2]


async def test_tesseract_error_on_an_image_is_metadata_only(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    import pytesseract

    def bad(img: Any, **kw: Any) -> str:
        raise pytesseract.TesseractError(1, "bad image")

    monkeypatch.setattr(pytesseract, "image_to_string", bad)
    monkeypatch.setattr(ocr, "tesseract_available", lambda: True)
    result = await _extract_image(settings, make_text_image(None))
    assert result.status is DocumentStatus.METADATA_ONLY
