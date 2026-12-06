"""Task 4: text extraction, chunking, embeddings, pgvector store, default CV."""

from __future__ import annotations

import hashlib
import io
import itertools
import json
import math
import os
import uuid
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.context import ToolContext
from app.db.models import Document, DocumentRole, DocumentStatus
from app.ingestion import queue
from app.ingestion.candidate import get_active_cv_id, load_default_cv, set_active_cv
from app.ingestion.chunking import chunk
from app.ingestion.extractors.text_doc import TextDocExtractor
from app.ingestion.registry import ChunkIn, ExtractorRegistry
from app.ingestion.worker import Worker
from app.main import create_app
from app.search.embeddings import FakeEmbedder, FastEmbedder, build_embedder
from app.search.vector_store import PgVectorStore, SearchFilter
from app.storage.base import ObjectStorage
from tests import test_ingestion as _shared
from tests.conftest import PROJECT_ROOT
from tests.fixtures import make_docx, make_pdf, pad_zip, read_fixture
from tests.test_ingestion import auth, db_exec, db_fetch, drain, make_tenant, upload

# Fixtures shared with the Task 3 tests (autouse cleanup included).
_clean_database = _shared._clean_database
maker = _shared.maker
storage = _shared.storage
tenant = _shared.tenant
captured_logs = _shared.captured_logs

DEFAULT_CV = PROJECT_ROOT / "data" / "candidate" / "default_cv.json"


def text_worker(
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    extractor: TextDocExtractor | None = None,
) -> Worker:
    registry = ExtractorRegistry()
    registry.register(extractor or TextDocExtractor())
    return Worker(
        sessionmaker=maker,
        storage=storage,
        settings=settings,
        registry=registry,
        worker_id="w-text",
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
    **form: str,
) -> uuid.UUID:
    r = await upload(client, key, data, filename=filename, mime=mime, **form)
    assert r.status_code in (200, 202), r.text
    await drain(worker)
    return uuid.UUID(r.json()["id"])


async def doc_row(url: str, doc_id: uuid.UUID) -> Any:
    rows = await db_fetch(url, "SELECT * FROM documents WHERE id = $1", doc_id)
    return rows[0]


async def chunk_rows(url: str, doc_id: uuid.UUID) -> list[Any]:
    return await db_fetch(
        url,
        "SELECT id, chunk_index, text, locator, embedding IS NOT NULL AS has_vec,"
        " tsv::text AS tsv FROM content_chunks WHERE document_id = $1 ORDER BY chunk_index",
        doc_id,
    )


def loc(row: Any) -> dict[str, Any]:
    value = row["locator"]
    return json.loads(value) if isinstance(value, str) else dict(value)


# --- chunking -------------------------------------------------------------------------


def test_chunk_short_text_is_one_chunk_with_provenance() -> None:
    out = chunk("  Hello there, world.  ", provenance={"page_number": 2})
    assert out == [ChunkIn(text="Hello there, world.", locator={"page_number": 2})]


def test_chunk_empty_text_is_no_chunks() -> None:
    assert chunk(" \n\t ", provenance={}) == []


def test_chunk_long_text_windows_with_overlap() -> None:
    words = [f"w{i}" for i in range(2000)]
    out = chunk(" ".join(words), provenance={"section": "Body"}, max_tokens=800, overlap=100)
    assert len(out) >= 3
    pieces = [c.text.split() for c in out]
    assert all(len(p) <= 800 for p in pieces)
    for prev, nxt in itertools.pairwise(pieces):
        assert prev[-100:] == nxt[:100]
    covered = {w for p in pieces for w in p}
    assert covered == set(words)
    assert all(c.locator == {"section": "Body"} for c in out)


def test_chunk_prefers_paragraph_boundaries() -> None:
    para1 = " ".join(f"a{i}" for i in range(60))
    para2 = " ".join(f"b{i}" for i in range(60))
    out = chunk(f"{para1}\n\n{para2}", provenance={}, max_tokens=100, overlap=10)
    assert len(out) == 2
    assert out[0].text == para1
    assert out[1].text.split()[:10] == para1.split()[-10:]
    assert out[1].text.endswith(para2)


def test_chunk_rejects_bad_overlap() -> None:
    with pytest.raises(ValueError):
        chunk("x", provenance={}, max_tokens=10, overlap=10)


# --- embeddings -------------------------------------------------------------------------


def test_fake_embedder_is_deterministic_normalised_and_384d() -> None:
    e = FakeEmbedder()
    a, b, c = e.embed(["python data pipelines", "python data pipelines", "gardening tips"])
    assert len(a) == 384
    assert a == b
    assert math.isclose(math.sqrt(sum(x * x for x in a)), 1.0, rel_tol=1e-6)
    near = e.embed(["python pipelines"])[0]
    assert sum(x * y for x, y in zip(a, near, strict=True)) > sum(
        x * y for x, y in zip(c, near, strict=True)
    )
    assert e.embed([]) == []


def test_build_embedder_from_settings(settings: Settings) -> None:
    assert isinstance(build_embedder(settings), FakeEmbedder)
    real = build_embedder(settings.model_copy(update={"embedder": "fastembed"}))
    assert isinstance(real, FastEmbedder)
    # Lazy: nothing is downloaded or loaded until the first embed call.
    assert real.loaded is False


def _huggingface_reachable() -> bool:
    try:
        r = httpx.head("https://huggingface.co", timeout=5, follow_redirects=True)
    except Exception:
        return False
    return r.status_code < 400


def test_fastembed_real_model(tmp_path: Path) -> None:
    cache = os.environ.get("FIT_TEST_MODEL_CACHE", str(tmp_path / "models"))
    if not (Path(cache).exists() and any(Path(cache).iterdir())) and not _huggingface_reachable():
        pytest.skip("bge-small model not cached and huggingface.co is unreachable")
    vectors = FastEmbedder(cache_dir=cache).embed(["Python engineer", "Gardening"])
    assert len(vectors) == 2
    assert all(len(v) == 384 for v in vectors)


# --- extraction end to end (upload -> worker -> chunks + vectors) -------------------------

TEXT_CASES = [
    ("sample.txt", "text/plain", "Kubernetes operators", {}),
    ("sample.md", "text/markdown", "data pipelines with Python", {"section": "Requirements"}),
    ("sample.html", "text/html", "message queues and observability", {}),
    ("sample.json", "application/json", "statistical modelling", {}),
    ("sample.xml", "application/xml", "incident response drills", {}),
    ("sample.py", "text/x-python", "relevance_score", {}),
]


@pytest.mark.parametrize(("name", "mime", "phrase", "expected_locator"), TEXT_CASES)
async def test_text_fixture_is_indexed_with_provenance(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
    name: str,
    mime: str,
    phrase: str,
    expected_locator: dict[str, Any],
) -> None:
    _, key = tenant
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, read_fixture(name), name, mime)
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED", doc["status_detail"]
    rows = await chunk_rows(database_url, doc_id)
    hits = [r for r in rows if phrase in r["text"]]
    assert hits, [r["text"] for r in rows]
    for key_, value in expected_locator.items():
        assert loc(hits[0])[key_] == value
    assert all(r["has_vec"] for r in rows)
    assert all(r["tsv"] for r in rows)


async def test_html_scripts_and_styles_are_stripped(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, read_fixture("sample.html"), "r.html", "text/html")
    joined = " ".join(r["text"] for r in await chunk_rows(database_url, doc_id))
    assert "Backend Developer" in joined
    for marker in ("scriptmarker", "hotpink", "stylemarker", "noscriptmarker"):
        assert marker not in joined


async def test_tsv_is_searchable(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, read_fixture("sample.txt"), "a.txt", "text/plain")
    rows = await db_fetch(
        database_url,
        "SELECT id FROM content_chunks WHERE document_id = $1"
        " AND tsv @@ plainto_tsquery('english', 'kubernetes operator')",
        doc_id,
    )
    assert len(rows) == 1


async def test_pdf_pages_have_page_numbers(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    pdf = make_pdf(["Cover page for a synthetic role", "Must know Terraform modules well"])
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, pdf, "role.pdf", "application/pdf")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED"
    rows = await chunk_rows(database_url, doc_id)
    by_page = {loc(r)["page_number"]: r["text"] for r in rows}
    assert "Terraform modules" in by_page[2]
    assert "Cover page" in by_page[1]
    meta = json.loads(doc["metadata"])
    assert meta["page_count"] == 2
    assert meta["needs_ocr_pages"] == []


async def test_pdf_over_page_cap_is_truncated(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    pages = [f"Synthetic page marker {i + 1}" for i in range(501)]
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, make_pdf(pages), "big.pdf", "application/pdf")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED"
    assert "500" in doc["status_detail"]
    assert "501" in doc["status_detail"]
    rows = await chunk_rows(database_url, doc_id)
    page_numbers = {loc(r)["page_number"] for r in rows}
    assert max(page_numbers) == 500
    assert not any("marker 501" in r["text"] for r in rows)
    meta = json.loads(doc["metadata"])
    assert meta["page_count"] == 501
    assert meta["pages_processed"] == 500


async def test_pdf_pages_without_text_are_marked_for_ocr(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    calls: list[list[int]] = []

    async def fake_ocr(
        ctx: ToolContext, doc: Document, data: bytes, page_numbers: list[int]
    ) -> list[ChunkIn]:
        calls.append(page_numbers)
        return [ChunkIn(text="Recovered scanned text", locator={"page_number": page_numbers[0]})]

    pdf = make_pdf(["Typed first page", "", "Typed third page"])
    worker = text_worker(maker, storage, settings, TextDocExtractor(ocr_hook=fake_ocr))
    doc_id = await ingest(client, worker, key, pdf, "scan.pdf", "application/pdf")
    doc = await doc_row(database_url, doc_id)
    assert json.loads(doc["metadata"])["needs_ocr_pages"] == [2]
    assert calls == [[2]]
    rows = await chunk_rows(database_url, doc_id)
    assert [loc(r)["page_number"] for r in rows] == [1, 2, 3]


async def test_scanned_only_pdf_without_ocr_is_metadata_only(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, make_pdf(["", ""]), "s.pdf", "application/pdf")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "METADATA_ONLY"
    assert "OCR" in doc["status_detail"]
    assert json.loads(doc["metadata"])["needs_ocr_pages"] == [1, 2]


async def test_docx_headings_become_sections(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    data = make_docx(
        [
            (None, ["Opening blurb for a synthetic posting."]),
            ("Responsibilities", ["Own the event streaming platform end to end."]),
            ("Nice to have", ["Exposure to graph databases."]),
        ]
    )
    worker = text_worker(maker, storage, settings)
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    doc_id = await ingest(client, worker, key, data, "role.docx", mime)
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "INDEXED", doc["status_detail"]
    rows = await chunk_rows(database_url, doc_id)
    by_section = {loc(r).get("section"): r["text"] for r in rows}
    assert "event streaming platform" in by_section["Responsibilities"]
    assert "graph databases" in by_section["Nice to have"]
    assert "Opening blurb" in by_section[None]


async def test_docx_zip_bomb_is_metadata_only(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    small = settings.model_copy(update={"max_zip_decompressed_bytes": 1024 * 1024})
    data = pad_zip(make_docx([("Role", ["Text"])]), "word/media/pad.bin", 2 * 1024 * 1024)
    assert len(data) < 100 * 1024
    worker = text_worker(maker, storage, small)
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    doc_id = await ingest(client, worker, key, data, "bomb.docx", mime)
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "METADATA_ONLY"
    assert "decompressed" in doc["status_detail"].lower()
    assert await chunk_rows(database_url, doc_id) == []


async def test_xml_external_entity_is_not_resolved(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
    tmp_path: Path,
) -> None:
    _, key = tenant
    secret = tmp_path / "secret.txt"
    secret.write_text("TOPSECRET-XXE-MARKER")
    xml = (
        '<?xml version="1.0"?>\n'
        f'<!DOCTYPE r [<!ENTITY x SYSTEM "file://{secret}">]>\n'
        "<r><title>Visible title</title><body>&x;</body></r>\n"
    ).encode()
    worker = text_worker(maker, storage, settings)
    doc_id = await ingest(client, worker, key, xml, "evil.xml", "application/xml")
    doc = await doc_row(database_url, doc_id)
    assert doc["status"] == "METADATA_ONLY"
    assert "entit" in doc["status_detail"].lower()
    rows = await chunk_rows(database_url, doc_id)
    assert not any("TOPSECRET" in r["text"] for r in rows)


async def test_extraction_logs_never_contain_text_or_filename(
    client: httpx.AsyncClient,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
    captured_logs: io.StringIO,
) -> None:
    _, key = tenant
    worker = text_worker(maker, storage, settings)
    await ingest(
        client, worker, key, b"UNIQUE-LOG-PHRASE in a job post", "secret-name.txt", "text/plain"
    )
    out = captured_logs.getvalue()
    assert "job finished" in out
    assert "UNIQUE-LOG-PHRASE" not in out
    assert "secret-name" not in out


# --- vector store -----------------------------------------------------------------------


async def test_pg_vector_store_query_filter_and_delete(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    worker = text_worker(maker, storage, settings)
    jd = await ingest(client, worker, key, read_fixture("sample.txt"), "a.txt", "text/plain")
    other = await ingest(client, worker, key, read_fixture("sample.json"), "b.json", "text/plain")
    other_tenant, other_key = await make_tenant(database_url, "tenant-b")
    foreign = await ingest(
        client, worker, other_key, read_fixture("sample.txt"), "a.txt", "text/plain"
    )
    store = PgVectorStore()
    vec = FakeEmbedder().embed(["Kubernetes operators"])[0]
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        hits = await store.query(ctx, vec, 5, SearchFilter())
        chunk_docs = {
            r["id"]: r["document_id"]
            for r in await db_fetch(database_url, "SELECT id, document_id FROM content_chunks")
        }
        assert {chunk_docs[cid] for cid, _ in hits} == {jd, other}
        assert chunk_docs[hits[0][0]] == jd
        assert hits[0][1] > hits[-1][1]
        assert foreign not in {chunk_docs[cid] for cid, _ in hits}

        only = await store.query(ctx, vec, 5, SearchFilter(document_ids=[other]))
        assert {chunk_docs[cid] for cid, _ in only} == {other}

        await store.delete(ctx, [cid for cid, _ in hits])
        await db.commit()
        assert await store.query(ctx, vec, 5, SearchFilter()) == []
    assert other_tenant != tenant_id


# --- default CV -----------------------------------------------------------------------


async def test_default_cv_loads_once_with_ids_and_becomes_active(
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, _ = tenant
    passages = json.loads(DEFAULT_CV.read_text())["passages"]
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        doc = await load_default_cv(ctx, DEFAULT_CV)
        assert doc.role == DocumentRole.CV
        assert doc.status == DocumentStatus.INDEXED
        assert await get_active_cv_id(ctx) == doc.id
    rows = await chunk_rows(database_url, doc.id)
    assert len(rows) == len(passages)
    assert [loc(r) for r in rows] == [
        {"section": p["sectionId"], "passage_id": p["id"]} for p in passages
    ]
    assert [r["text"] for r in rows] == [p["text"] for p in passages]
    assert all(r["has_vec"] for r in rows)

    # Idempotent: a restart neither duplicates the document nor its chunks.
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t2", db=db, settings=settings)
        again = await load_default_cv(ctx, DEFAULT_CV)
    assert again.id == doc.id
    assert len(await db_fetch(database_url, "SELECT id FROM documents")) == 1
    assert len(await chunk_rows(database_url, doc.id)) == len(passages)


async def test_startup_loads_default_cv_for_demo_tenant(
    settings: Settings, database_url: str
) -> None:
    cfg = settings.model_copy(
        update={"load_default_cv_on_startup": True, "default_cv_path": str(DEFAULT_CV)}
    )
    for _ in range(2):  # second start: still a single CV document
        application = create_app(cfg)
        async with application.router.lifespan_context(application):
            await application.state.default_cv_task
    docs = await db_fetch(
        database_url,
        "SELECT d.id, t.active_cv_id FROM documents d JOIN tenants t ON t.id = d.tenant_id"
        " WHERE t.name = $1",
        cfg.demo_tenant_name,
    )
    assert len(docs) == 1
    assert docs[0]["active_cv_id"] == docs[0]["id"]


async def test_uploading_a_cv_replaces_the_active_cv(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        default = await load_default_cv(ctx, DEFAULT_CV)
    worker = text_worker(maker, storage, settings)
    new_cv = await ingest(
        client, worker, key, b"My synthetic CV: ten years of Rust.", "cv.txt", "text/plain",
        role="cv",
    )
    assert new_cv != default.id
    active = await db_fetch(database_url, "SELECT active_cv_id FROM tenants WHERE id = $1",
                            tenant_id)
    assert active[0]["active_cv_id"] == new_cv


async def test_cv_upload_of_existing_bytes_promotes_existing_document(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    worker = text_worker(maker, storage, settings)
    data = b"Synthetic resume text: Go, gRPC and Postgres."
    first = await ingest(client, worker, key, data, "r.txt", "text/plain", role="other")
    r = await upload(client, key, data, filename="again.txt", role="cv")
    assert r.status_code == 200
    assert r.json()["duplicate"] is True
    assert r.json()["id"] == str(first)
    doc = await doc_row(database_url, first)
    assert doc["role"] == "cv"
    active = await db_fetch(database_url, "SELECT active_cv_id FROM tenants WHERE id = $1",
                            tenant_id)
    assert active[0]["active_cv_id"] == first
    assert len(await db_fetch(database_url, "SELECT id FROM ingestion_jobs")) == 1


async def test_set_active_cv_rejects_other_tenants_document(
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, _ = tenant
    other_id, _ = await make_tenant(database_url, "tenant-b")
    async with maker() as db:
        ctx = ToolContext(tenant_id=other_id, request_id="t", db=db, settings=settings)
        doc = await load_default_cv(ctx, DEFAULT_CV)
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        with pytest.raises(LookupError):
            await set_active_cv(ctx, doc.id)
        assert await get_active_cv_id(ctx) is None


async def test_deleting_active_cv_clears_it(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        doc = await load_default_cv(ctx, DEFAULT_CV)
    r = await client.delete(f"/v1/documents/{doc.id}", headers=auth(key))
    assert r.status_code == 204
    active = await db_fetch(database_url, "SELECT active_cv_id FROM tenants WHERE id = $1",
                            tenant_id)
    assert active[0]["active_cv_id"] is None


# --- Task 3 review carry-overs ------------------------------------------------------------


async def test_superseded_job_completes_without_touching_document(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    r = await upload(client, key, b"version one of a synthetic posting")
    doc_id = uuid.UUID(r.json()["id"])
    newer = hashlib.sha256(b"version two").hexdigest()
    await db_exec(
        database_url,
        "UPDATE documents SET file_hash = $1, status = 'INDEXED', status_detail = 'kept'"
        " WHERE id = $2",
        newer,
        doc_id,
    )
    worker = text_worker(maker, storage, settings)
    assert await drain(worker) == 1
    doc = await doc_row(database_url, doc_id)
    assert (doc["status"], doc["status_detail"]) == ("INDEXED", "kept")
    jobs = await db_fetch(database_url, "SELECT status, attempts FROM ingestion_jobs")
    assert [(j["status"], j["attempts"]) for j in jobs] == [("done", 1)]


async def test_reuploading_a_failed_document_requeues_it(
    client: httpx.AsyncClient,
    database_url: str,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    data = b"bytes of a document whose ingestion died"
    r = await upload(client, key, data)
    doc_id = uuid.UUID(r.json()["id"])
    await db_exec(
        database_url,
        "UPDATE documents SET status = 'FAILED', status_detail = 'x' WHERE id = $1",
        doc_id,
    )
    await db_exec(database_url, "UPDATE ingestion_jobs SET status = 'dead', attempts = 3")
    again = await upload(client, key, data)
    assert again.status_code == 202
    assert again.json() == {"id": str(doc_id), "status": "UPLOADED", "duplicate": True}
    doc = await doc_row(database_url, doc_id)
    assert (doc["status"], doc["status_detail"]) == ("UPLOADED", None)
    jobs = await db_fetch(database_url, "SELECT status, attempts FROM ingestion_jobs")
    assert [(j["status"], j["attempts"]) for j in jobs] == [("queued", 0)]


async def test_requeue_is_a_no_op_for_live_jobs(
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    tenant: tuple[uuid.UUID, str],
    client: httpx.AsyncClient,
) -> None:
    _, key = tenant
    r = await upload(client, key, b"a queued synthetic document")
    doc_id = uuid.UUID(r.json()["id"])
    sha = hashlib.sha256(b"a queued synthetic document").hexdigest()
    async with maker() as db:
        assert await queue.requeue(db, doc_id, sha) is None
        await db.commit()
    jobs = await db_fetch(database_url, "SELECT status FROM ingestion_jobs")
    assert [j["status"] for j in jobs] == ["queued"]


def test_compose_worker_grace_period_and_model_volume() -> None:
    compose = (PROJECT_ROOT / "docker-compose.yml").read_text()
    worker = compose.split("\n  worker:\n", 1)[1]
    assert "stop_grace_period: 90s" in worker
    assert "models:/srv/data/models" in compose
    assert "EMBEDDING_CACHE_DIR: /srv/data/models" in compose



# --- Fix round 1: chunk window, CV activation, shared deadline ---------------------------


def test_default_chunk_window_fits_the_embedding_model() -> None:
    assert Settings().chunk_max_words == 350
    assert Settings().chunk_overlap_words == 50
    sections = [
        (
            "\n\n".join(" ".join(f"s{s}p{p}w{i}" for i in range(120)) for p in range(15)),
            {"section": f"S{s}"},
        )
        for s in range(3)
    ]
    from app.ingestion.chunking import chunk_segments

    out = chunk_segments(sections)
    assert len(out) > 6
    assert all(len(c.text.split()) <= 350 for c in out)
    assert {c.locator["section"] for c in out} == {"S0", "S1", "S2"}
    same = [c for c in out if c.locator["section"] == "S0"]
    for prev, nxt in itertools.pairwise(same):
        assert prev.text.split()[-50:] == nxt.text.split()[:50]
    # One long paragraph: windows advance by 350 - 50 words.
    long_one = chunk(" ".join(f"w{i}" for i in range(1000)), provenance={})
    assert [len(c.text.split()) for c in long_one] == [350, 350, 350, 100]
    assert long_one[1].text.split()[:50] == long_one[0].text.split()[-50:]


async def test_non_cv_upload_does_not_displace_the_active_cv(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    async with maker() as db:
        ctx = ToolContext(tenant_id=tenant_id, request_id="t", db=db, settings=settings)
        default = await load_default_cv(ctx, DEFAULT_CV)
    worker = text_worker(maker, storage, settings)
    await ingest(client, worker, key, b"A synthetic job posting.", "jd.txt", "text/plain",
                 role="job_description")
    active = await db_fetch(database_url, "SELECT active_cv_id FROM tenants WHERE id = $1",
                            tenant_id)
    assert active[0]["active_cv_id"] == default.id


async def test_older_cv_upload_cannot_displace_a_newer_active_cv(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    worker = text_worker(maker, storage, settings)
    older = await ingest(client, worker, key, b"Synthetic CV, older upload.", "a.txt",
                         "text/plain", role="cv")
    newer = await ingest(client, worker, key, b"Synthetic CV, newer upload.", "b.txt",
                         "text/plain", role="cv")
    sql = "SELECT active_cv_id FROM tenants WHERE id = $1"
    assert (await db_fetch(database_url, sql, tenant_id))[0]["active_cv_id"] == newer
    # The older document's job runs again after the newer one was activated.
    await db_exec(database_url, "UPDATE ingestion_jobs SET status = 'queued', attempts = 0"
                  " WHERE doc_id = $1", older)
    assert await drain(worker) == 1
    assert (await doc_row(database_url, older))["status"] == "INDEXED"
    assert (await db_fetch(database_url, sql, tenant_id))[0]["active_cv_id"] == newer


class _SlowEmbedder(FakeEmbedder):
    def embed(self, texts: list[str]) -> list[list[float]]:
        import time

        time.sleep(0.4)
        return super().embed(texts)


class _SlowExtractor(TextDocExtractor):
    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> Any:
        import asyncio

        await asyncio.sleep(0.4)
        return await super().extract(ctx, doc, data)


async def test_extract_and_embed_share_one_deadline(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    import time

    _, key = tenant
    tight = settings.model_copy(update={"extraction_timeout_seconds": 0.6})
    worker = text_worker(maker, storage, tight, _SlowExtractor())
    worker.embedder = _SlowEmbedder()  # 0.4 s + 0.4 s: each fits 0.6 s, together not
    r = await upload(client, key, b"A synthetic posting about deadlines.")
    doc_id = uuid.UUID(r.json()["id"])
    started = time.perf_counter()
    assert await worker.run_once() is True
    assert time.perf_counter() - started < 0.78
    jobs = await db_fetch(database_url, "SELECT status, last_error FROM ingestion_jobs")
    assert jobs[0]["status"] == "failed"
    assert jobs[0]["last_error"] and "Timeout" in jobs[0]["last_error"]
    assert (await doc_row(database_url, doc_id))["status"] != "INDEXED"
