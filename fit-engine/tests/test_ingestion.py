"""Task 3: documents API, Postgres job queue, worker, classifier, registry."""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import logging
import os
import secrets
import signal
import sys
import uuid
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import asyncpg
import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.context import ToolContext
from app.core.logging import JsonFormatter
from app.core.security import hash_api_key
from app.db.models import Document, DocumentStatus
from app.ingestion import queue
from app.ingestion.classifier import Classification, classify
from app.ingestion.extractors.fallback import FallbackExtractor
from app.ingestion.registry import ChunkIn, ExtractorRegistry, ExtractResult
from app.ingestion.worker import Worker
from app.storage.base import ObjectStorage, object_key
from tests.conftest import PROJECT_ROOT, _asyncpg_dsn

MB = 1024 * 1024
PDF_BYTES = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"


# --- helpers --------------------------------------------------------------------


@pytest.fixture(autouse=True)
async def _clean_database(database_url: str) -> None:
    """Every test starts with no tenants, documents or jobs."""
    conn = await asyncpg.connect(_asyncpg_dsn(database_url))
    try:
        await conn.execute("TRUNCATE tenants CASCADE")
    finally:
        await conn.close()


async def db_fetch(url: str, sql: str, *args: Any) -> list[asyncpg.Record]:
    conn = await asyncpg.connect(_asyncpg_dsn(url))
    try:
        return list(await conn.fetch(sql, *args))
    finally:
        await conn.close()


async def db_exec(url: str, sql: str, *args: Any) -> None:
    conn = await asyncpg.connect(_asyncpg_dsn(url))
    try:
        await conn.execute(sql, *args)
    finally:
        await conn.close()


async def make_tenant(url: str, name: str) -> tuple[uuid.UUID, str]:
    key = secrets.token_urlsafe(32)
    rows = await db_fetch(
        url,
        "INSERT INTO tenants (name, key_sha256) VALUES ($1, $2) RETURNING id",
        name,
        hash_api_key(key),
    )
    return rows[0]["id"], key


def stored_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file()] if root.exists() else []


def auth(key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {key}"}


def unique_text(label: str = "doc") -> bytes:
    return f"{label} {uuid.uuid4()}\nSome plain text for a test.\n".encode()


async def upload(
    client: httpx.AsyncClient,
    key: str,
    data: bytes,
    filename: str = "notes.txt",
    mime: str = "text/plain",
    **form: str,
) -> httpx.Response:
    return await client.post(
        "/v1/documents",
        headers=auth(key),
        files={"file": (filename, data, mime)},
        data=form,
    )


class ChunkingExtractor:
    """Test extractor: a fixed number of chunks for text files."""

    modalities = frozenset({"text"})

    def __init__(self, n: int = 2, delay: float = 0.0) -> None:
        self.n = n
        self.delay = delay
        self.calls = 0

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        self.calls += 1
        if self.delay:
            await asyncio.sleep(self.delay)
        return ExtractResult(
            status=DocumentStatus.INDEXED,
            chunks=[ChunkIn(text=f"part {i}", locator={"part": i}) for i in range(self.n)],
        )


class RaisingExtractor:
    modalities = frozenset({"text"})

    def __init__(self, fail_times: int = 10**9) -> None:
        self.fail_times = fail_times
        self.calls = 0

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        self.calls += 1
        if self.calls <= self.fail_times:
            # The message carries file content: it must never reach logs or the DB.
            raise RuntimeError("parser choked on SECRET-CONTENT-" + data[:8].hex())
        return ExtractResult(status=DocumentStatus.INDEXED, chunks=[ChunkIn(text="ok")])


def registry_with(extractor: Any) -> ExtractorRegistry:
    reg = ExtractorRegistry()
    reg.register(extractor)
    return reg


@pytest.fixture
def maker(app: FastAPI) -> async_sessionmaker[AsyncSession]:
    m: async_sessionmaker[AsyncSession] = app.state.sessionmaker
    return m


@pytest.fixture
def storage(app: FastAPI) -> ObjectStorage:
    s: ObjectStorage = app.state.storage
    return s


def make_worker(
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    registry: ExtractorRegistry | None = None,
    worker_id: str = "w-test",
) -> Worker:
    return Worker(
        sessionmaker=maker,
        storage=storage,
        settings=settings,
        registry=registry or ExtractorRegistry(),
        worker_id=worker_id,
    )


async def drain(worker: Worker, limit: int = 20) -> int:
    n = 0
    while n < limit and await worker.run_once():
        n += 1
    return n


async def expire_backoff(url: str) -> None:
    await db_exec(url, "UPDATE ingestion_jobs SET lease_until = now() - interval '1 second'")


@pytest.fixture
async def tenant(database_url: str) -> tuple[uuid.UUID, str]:
    return await make_tenant(database_url, "tenant-a")


@pytest.fixture
def captured_logs() -> Iterator[io.StringIO]:
    buf = io.StringIO()
    handler = logging.StreamHandler(buf)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    old_level = root.level
    root.setLevel(logging.DEBUG)
    root.addHandler(handler)
    try:
        yield buf
    finally:
        root.removeHandler(handler)
        root.setLevel(old_level)


# --- upload -----------------------------------------------------------------------


async def test_upload_returns_202_and_enqueues(
    client: httpx.AsyncClient,
    database_url: str,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    data = unique_text()
    r = await upload(client, key, data, filename="Jane Doe CV.txt", role="job_description")
    assert r.status_code == 202, r.text
    body = r.json()
    assert body["status"] == "UPLOADED"
    doc_id = uuid.UUID(body["id"])
    sha = hashlib.sha256(data).hexdigest()

    docs = await db_fetch(database_url, "SELECT * FROM documents WHERE id = $1", doc_id)
    assert len(docs) == 1
    doc = docs[0]
    assert doc["tenant_id"] == tenant_id
    assert doc["file_hash"] == sha
    assert doc["size_bytes"] == len(data)
    assert doc["role"] == "job_description"
    assert doc["filename"] == "Jane Doe CV.txt"
    # The storage key never contains the user's filename.
    assert doc["storage_key"] == object_key(tenant_id, doc_id, sha)
    stored = Path(settings.storage_root) / doc["storage_key"]
    assert stored.read_bytes() == data

    jobs = await db_fetch(database_url, "SELECT * FROM ingestion_jobs WHERE doc_id = $1", doc_id)
    assert len(jobs) == 1
    assert jobs[0]["status"] == "queued"
    assert jobs[0]["file_hash"] == sha
    assert jobs[0]["tenant_id"] == tenant_id
    assert jobs[0]["max_attempts"] == 3

    got = await client.get(f"/v1/documents/{doc_id}", headers=auth(key))
    assert got.status_code == 200
    assert got.json()["status"] == "UPLOADED"
    assert got.json()["role"] == "job_description"
    listed = await client.get("/v1/documents", headers=auth(key))
    assert [d["id"] for d in listed.json()] == [str(doc_id)]


async def test_upload_over_25_mb_is_413_and_nothing_stored(
    client: httpx.AsyncClient,
    database_url: str,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    assert settings.max_upload_bytes == 25 * MB
    r = await upload(client, key, b"a" * (25 * MB + 1), mime="application/octet-stream")
    assert r.status_code == 413
    assert await db_fetch(database_url, "SELECT id FROM documents") == []
    assert await db_fetch(database_url, "SELECT id FROM ingestion_jobs") == []
    assert await asyncio.to_thread(stored_files, Path(settings.storage_root)) == []


async def test_upload_limit_boundary(
    database_url: str, demo_key: str, tmp_path: Path, tenant: tuple[uuid.UUID, str]
) -> None:
    from pydantic import SecretStr

    from app.main import create_app

    s = Settings(
        _env_file=None,  # type: ignore[call-arg]
        database_url=database_url,
        demo_api_key=SecretStr(demo_key),
        storage_root=str(tmp_path / "s"),
        max_upload_bytes=1000,
        embedder="fake",
        load_default_cv_on_startup=False,
    )
    application = create_app(s)
    async with application.router.lifespan_context(application):
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            _, key = tenant
            ok = await upload(c, key, b"x" * 1000)
            assert ok.status_code == 202
            too_big = await upload(c, key, b"y" * 1001)
            assert too_big.status_code == 413


async def test_capped_read_stops_at_limit_plus_one() -> None:
    from app.ingestion.documents import UploadTooLargeError, read_capped

    class Endless:
        consumed = 0

        async def read(self, size: int = -1) -> bytes:
            assert size > 0, "must never read without a size"
            self.consumed += size
            return b"z" * size

    src = Endless()
    with pytest.raises(UploadTooLargeError):
        await read_capped(src, limit=10 * MB)
    assert src.consumed == 10 * MB + 1


async def test_upload_validation(
    client: httpx.AsyncClient, database_url: str, tenant: tuple[uuid.UUID, str]
) -> None:
    _, key = tenant
    assert (await upload(client, key, unique_text(), role="boss")).status_code == 422
    assert (await upload(client, key, b"")).status_code == 400
    missing = await client.post(
        "/v1/documents", headers=auth(key), files={"other": ("a.txt", b"x", "text/plain")}
    )
    assert missing.status_code == 422
    assert (await client.post("/v1/documents", files={"file": ("a", b"x")})).status_code == 401
    bad_conv = await upload(client, key, unique_text(), conversation_id="not-a-uuid")
    assert bad_conv.status_code == 422

    # A conversation belonging to another tenant is invisible.
    other_id, _ = await make_tenant(database_url, "tenant-b")
    rows = await db_fetch(
        database_url,
        "INSERT INTO conversations (tenant_id) VALUES ($1) RETURNING id",
        other_id,
    )
    r = await upload(client, key, unique_text(), conversation_id=str(rows[0]["id"]))
    assert r.status_code == 404
    assert await db_fetch(database_url, "SELECT id FROM documents") == []


async def test_upload_with_own_conversation(
    client: httpx.AsyncClient, database_url: str, tenant: tuple[uuid.UUID, str]
) -> None:
    tenant_id, key = tenant
    rows = await db_fetch(
        database_url, "INSERT INTO conversations (tenant_id) VALUES ($1) RETURNING id", tenant_id
    )
    conv_id = rows[0]["id"]
    r = await upload(client, key, unique_text(), conversation_id=str(conv_id))
    assert r.status_code == 202
    got = await client.get(f"/v1/documents/{r.json()['id']}", headers=auth(key))
    assert got.json()["conversation_id"] == str(conv_id)


# --- Review Focus 1: duplicates ------------------------------------------------------


async def test_duplicate_upload_one_job_one_set_of_chunks(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    data = unique_text()
    first = await upload(client, key, data, filename="a.txt")
    second = await upload(client, key, data, filename="renamed.txt")
    assert first.status_code == 202
    # Duplicate: 200 with the existing document; nothing new is queued.
    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert second.json()["duplicate"] is True
    assert len(await db_fetch(database_url, "SELECT id FROM documents")) == 1
    assert len(await db_fetch(database_url, "SELECT id FROM ingestion_jobs")) == 1

    extractor = ChunkingExtractor(n=2)
    worker = make_worker(maker, storage, settings, registry_with(extractor))
    assert await drain(worker) == 1

    third = await upload(client, key, data)
    assert third.status_code == 200
    assert await drain(worker) == 0
    assert extractor.calls == 1
    assert len(await db_fetch(database_url, "SELECT id FROM ingestion_jobs")) == 1
    chunks = await db_fetch(database_url, "SELECT chunk_index FROM content_chunks")
    assert sorted(c["chunk_index"] for c in chunks) == [0, 1]
    doc = (await client.get(f"/v1/documents/{first.json()['id']}", headers=auth(key))).json()
    assert doc["status"] == "INDEXED"


async def test_changed_bytes_create_a_new_job(
    client: httpx.AsyncClient,
    app: FastAPI,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    v1 = unique_text("v1")
    r = await upload(client, key, v1)
    doc_id = uuid.UUID(r.json()["id"])
    h1 = hashlib.sha256(v1).hexdigest()

    extractor = ChunkingExtractor(n=3)
    worker = make_worker(maker, storage, settings, registry_with(extractor))
    assert await drain(worker) == 1

    # Same (doc, hash) pair: no new job.
    async with maker() as db:
        assert await queue.enqueue(db, doc_id, h1) is None
        await db.commit()

    # New bytes under the same document: a new job, and the chunks are replaced.
    v2 = unique_text("v2")
    h2 = hashlib.sha256(v2).hexdigest()
    new_key = object_key(tenant_id, doc_id, h2)
    await storage.put(new_key, v2, "text/plain")
    async with maker() as db:
        doc = await db.get(Document, doc_id)
        assert doc is not None
        doc.file_hash, doc.storage_key, doc.size_bytes = h2, new_key, len(v2)
        job = await queue.enqueue(db, doc_id, h2)
        assert job is not None
        assert job.file_hash == h2
        await db.commit()

    extractor.n = 1
    assert await drain(worker) == 1
    jobs = await db_fetch(
        database_url, "SELECT file_hash, status FROM ingestion_jobs ORDER BY created_at"
    )
    assert [(j["file_hash"], j["status"]) for j in jobs] == [(h1, "done"), (h2, "done")]
    chunks = await db_fetch(database_url, "SELECT text FROM content_chunks")
    assert [c["text"] for c in chunks] == ["part 0"]

    # A different file uploaded through the API is a different document and job.
    other = await upload(client, key, unique_text("v3"))
    assert other.status_code == 202
    assert other.json()["id"] != str(doc_id)
    assert len(await db_fetch(database_url, "SELECT id FROM ingestion_jobs")) == 3


# --- Review Focus 2: leases -----------------------------------------------------------


async def test_killed_worker_job_is_reclaimed_after_lease(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    r = await upload(client, key, unique_text())
    doc_id = r.json()["id"]

    # A worker claims the job and then dies without finishing it.
    async with maker() as db:
        job = await queue.claim(db, "w-killed")
        assert job is not None
    rows = await db_fetch(
        database_url,
        "SELECT status, attempts, lease_until - now() AS left FROM ingestion_jobs",
    )
    assert rows[0]["status"] == "running"
    assert rows[0]["attempts"] == 1
    assert 110 <= rows[0]["left"].total_seconds() <= 120

    worker = make_worker(maker, storage, settings, registry_with(ChunkingExtractor()), "w-2")
    assert await worker.run_once() is False  # lease still held

    await db_exec(
        database_url, "UPDATE ingestion_jobs SET lease_until = now() - interval '1 second'"
    )
    assert await worker.run_once() is True
    rows = await db_fetch(database_url, "SELECT status, attempts FROM ingestion_jobs")
    assert (rows[0]["status"], rows[0]["attempts"]) == ("done", 2)
    doc = (await client.get(f"/v1/documents/{doc_id}", headers=auth(key))).json()
    assert doc["status"] == "INDEXED"

    # The dead worker's late completion is fenced off.
    async with maker() as db:
        assert await queue.complete(db, job) is False


async def test_expired_lease_on_last_attempt_goes_dead(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    r = await upload(client, key, unique_text())
    await db_exec(
        database_url,
        "UPDATE ingestion_jobs SET status = 'running', attempts = 3, "
        "lease_until = now() - interval '1 second'",
    )
    worker = make_worker(maker, storage, settings, registry_with(ChunkingExtractor()))
    assert await worker.run_once() is False
    rows = await db_fetch(database_url, "SELECT status FROM ingestion_jobs")
    assert rows[0]["status"] == "dead"
    doc = (await client.get(f"/v1/documents/{r.json()['id']}", headers=auth(key))).json()
    assert doc["status"] == "FAILED"
    assert doc["status_detail"]


# --- retries ----------------------------------------------------------------------


async def test_retry_backoff_then_dead_after_three_attempts(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
    captured_logs: io.StringIO,
) -> None:
    _, key = tenant
    r = await upload(client, key, unique_text())
    doc_id = r.json()["id"]
    extractor = RaisingExtractor()
    worker = make_worker(maker, storage, settings, registry_with(extractor))

    for attempt, backoff in ((1, 2), (2, 4)):
        assert await worker.run_once() is True
        rows = await db_fetch(
            database_url,
            "SELECT status, attempts, last_error, "
            "extract(epoch FROM lease_until - now()) AS wait FROM ingestion_jobs",
        )
        job = rows[0]
        assert job["status"] == "failed"
        assert job["attempts"] == attempt
        assert backoff - 1 <= float(job["wait"]) <= backoff
        assert job["last_error"] == "RuntimeError"
        assert await worker.run_once() is False  # still backing off
        await expire_backoff(database_url)

    assert await worker.run_once() is True
    rows = await db_fetch(database_url, "SELECT status, attempts, last_error FROM ingestion_jobs")
    assert (rows[0]["status"], rows[0]["attempts"]) == ("dead", 3)
    assert await worker.run_once() is False
    assert extractor.calls == 3

    doc = (await client.get(f"/v1/documents/{doc_id}", headers=auth(key))).json()
    assert doc["status"] == "FAILED"
    assert doc["status_detail"] == "Extraction failed after 3 attempts (RuntimeError)"
    logs = captured_logs.getvalue()
    assert "SECRET-CONTENT" not in logs
    assert "notes.txt" not in logs
    assert doc_id in logs


async def test_extractor_errors_never_crash_the_worker_loop(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    first = (await upload(client, key, unique_text("a"))).json()["id"]
    extractor = RaisingExtractor(fail_times=1)
    worker = make_worker(maker, storage, settings, registry_with(extractor))
    stop = asyncio.Event()
    task = asyncio.create_task(worker.run(stop, poll_interval=0.05))
    try:
        for _ in range(100):
            rows = await db_fetch(database_url, "SELECT status FROM ingestion_jobs")
            if rows and rows[0]["status"] == "failed":
                break
            await asyncio.sleep(0.05)
        assert not task.done()
        await expire_backoff(database_url)
        for _ in range(100):
            rows = await db_fetch(database_url, "SELECT status FROM ingestion_jobs")
            if rows[0]["status"] == "done":
                break
            await asyncio.sleep(0.05)
        assert rows[0]["status"] == "done"
        assert not task.done()
    finally:
        stop.set()
        await asyncio.wait_for(task, 5)
    doc = (await client.get(f"/v1/documents/{first}", headers=auth(key))).json()
    assert doc["status"] == "INDEXED"


async def test_extraction_timeout_is_a_retryable_failure(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    await upload(client, key, unique_text())
    fast = settings.model_copy(update={"extraction_timeout_seconds": 0.1})
    worker = make_worker(maker, storage, fast, registry_with(ChunkingExtractor(delay=5)))
    assert await worker.run_once() is True
    rows = await db_fetch(database_url, "SELECT status, last_error FROM ingestion_jobs")
    assert (rows[0]["status"], rows[0]["last_error"]) == ("failed", "TimeoutError")
    assert await db_fetch(database_url, "SELECT id FROM content_chunks") == []


async def test_stop_finishes_current_job_then_returns(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    doc_id = (await upload(client, key, unique_text())).json()["id"]
    await upload(client, key, unique_text("second"))
    worker = make_worker(maker, storage, settings, registry_with(ChunkingExtractor(delay=0.5)))
    stop = asyncio.Event()
    task = asyncio.create_task(worker.run(stop, poll_interval=0.05))
    for _ in range(100):
        rows = await db_fetch(
            database_url, "SELECT status FROM documents WHERE status = $1", "PROCESSING"
        )
        if rows:
            break
        await asyncio.sleep(0.02)
    stop.set()
    await asyncio.wait_for(task, 5)
    statuses = await db_fetch(database_url, "SELECT id, status FROM documents")
    by_id = {str(r["id"]): r["status"] for r in statuses}
    assert by_id[doc_id] == "INDEXED"
    # The second job was never started.
    assert sorted(by_id.values()) == ["INDEXED", "UPLOADED"]


async def test_worker_module_exits_cleanly_on_sigterm(database_url: str, tmp_path: Path) -> None:
    env = {
        **os.environ,
        "DATABASE_URL": database_url,
        "STORAGE_ROOT": str(tmp_path / "storage"),
        "WORKER_POLL_SECONDS": "0.1",
    }
    env.pop("DEMO_API_KEY", None)
    proc = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "app.ingestion.worker",
        cwd=PROJECT_ROOT,
        env=env,
        stderr=asyncio.subprocess.PIPE,
    )
    assert proc.stderr is not None
    try:
        while True:
            line = await asyncio.wait_for(proc.stderr.readline(), 15)
            assert line, "worker exited before starting"
            if json.loads(line).get("msg") == "worker started":
                break
        proc.send_signal(signal.SIGTERM)
        rest = await asyncio.wait_for(proc.stderr.read(), 10)
        assert await asyncio.wait_for(proc.wait(), 10) == 0
        msgs = [json.loads(x)["msg"] for x in rest.splitlines() if x.strip()]
        assert "worker stopped" in msgs
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()


# --- fallback -----------------------------------------------------------------------


async def test_unknown_binary_is_unsupported_preview_only(
    client: httpx.AsyncClient,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    data = bytes([0x00, 0x13, 0x37, 0xFE, 0x01, 0x80, 0x00, 0x9F]) * 64 + secrets.token_bytes(16)
    r = await upload(client, key, data, filename="blob.bin", mime="application/octet-stream")
    worker = make_worker(maker, storage, settings)  # empty registry: fallback only
    assert await drain(worker) == 1
    doc = (await client.get(f"/v1/documents/{r.json()['id']}", headers=auth(key))).json()
    assert doc["status"] == "UNSUPPORTED_PREVIEW_ONLY"
    assert doc["modality"] == "unknown"
    meta = doc["metadata"]
    assert meta["size_bytes"] == len(data)
    assert meta["mime"] == "application/octet-stream"
    assert meta["magic_hex"] == data[:16].hex()
    assert doc["status_detail"]


async def test_fallback_extractor_directly() -> None:
    result = await FallbackExtractor().extract(
        None,  # type: ignore[arg-type]
        Document(content_type="application/x-thing", size_bytes=3, doc_metadata={}),
        b"\x01\x02\x03",
    )
    assert result.status == DocumentStatus.UNSUPPORTED_PREVIEW_ONLY
    assert result.chunks == [] and result.tables == []
    assert result.metadata["magic_hex"] == "010203"


# --- tenancy and delete ----------------------------------------------------------------


async def test_tenant_cannot_read_or_delete_another_tenants_document(
    client: httpx.AsyncClient, database_url: str, tenant: tuple[uuid.UUID, str]
) -> None:
    _, key_a = tenant
    _, key_b = await make_tenant(database_url, "tenant-b")
    b_doc = (await upload(client, key_b, unique_text("b"))).json()["id"]

    assert (await client.get(f"/v1/documents/{b_doc}", headers=auth(key_a))).status_code == 404
    assert (await client.delete(f"/v1/documents/{b_doc}", headers=auth(key_a))).status_code == 404
    assert (await client.get("/v1/documents", headers=auth(key_a))).json() == []
    assert (await client.get(f"/v1/documents/{b_doc}", headers=auth(key_b))).status_code == 200
    missing = await client.get(f"/v1/documents/{uuid.uuid4()}", headers=auth(key_a))
    assert missing.status_code == 404
    assert (await client.get("/v1/documents/not-a-uuid", headers=auth(key_a))).status_code == 422

    # The same bytes uploaded by another tenant are a separate document.
    same = await upload(client, key_a, b"shared bytes")
    other = await upload(client, key_b, b"shared bytes")
    assert same.status_code == other.status_code == 202
    assert same.json()["id"] != other.json()["id"]


async def test_delete_removes_storage_object_and_rows(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    storage: ObjectStorage,
    settings: Settings,
    tenant: tuple[uuid.UUID, str],
) -> None:
    tenant_id, key = tenant
    data = unique_text()
    doc_id = uuid.UUID((await upload(client, key, data)).json()["id"])
    worker = make_worker(maker, storage, settings, registry_with(ChunkingExtractor(n=2)))
    assert await drain(worker) == 1

    schema = "t_" + uuid.uuid4().hex[:12]
    await db_exec(database_url, f'CREATE SCHEMA "{schema}"')
    await db_exec(database_url, f'CREATE TABLE "{schema}"."roles_sheet1" (title text)')
    await db_exec(
        database_url,
        "INSERT INTO tabular_tables (tenant_id, document_id, schema_name, table_name) "
        "VALUES ($1, $2, $3, 'roles_sheet1')",
        tenant_id,
        doc_id,
        schema,
    )
    stored = Path(settings.storage_root) / object_key(
        tenant_id, doc_id, hashlib.sha256(data).hexdigest()
    )
    assert stored.exists()

    try:
        r = await client.delete(f"/v1/documents/{doc_id}", headers=auth(key))
        assert r.status_code == 204
        assert not stored.exists()
        for table, col in (
            ("documents", "id"),
            ("content_chunks", "document_id"),
            ("ingestion_jobs", "doc_id"),
            ("tabular_tables", "document_id"),
        ):
            sql = f"SELECT 1 FROM {table} WHERE {col} = $1"  # noqa: S608 - fixed names
            rows = await db_fetch(database_url, sql, doc_id)
            assert rows == [], table
        exists = await db_fetch(
            database_url,
            "SELECT 1 FROM pg_tables WHERE schemaname = $1 AND tablename = 'roles_sheet1'",
            schema,
        )
        assert exists == []
        assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(key))).status_code == 404
        again = await client.delete(f"/v1/documents/{doc_id}", headers=auth(key))
        assert again.status_code == 404
    finally:
        await db_exec(database_url, f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')


# --- classifier ------------------------------------------------------------------------


def _zip(members: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, content in members.items():
            zf.writestr(name, content)
    return buf.getvalue()


DOCX = _zip({"[Content_Types].xml": b"<Types/>", "word/document.xml": b"<w:document/>"})
XLSX = _zip({"[Content_Types].xml": b"<Types/>", "xl/workbook.xml": b"<workbook/>"})
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


@pytest.mark.parametrize(
    ("data", "filename", "mime", "expected"),
    [
        # Magic bytes win over a misleading name and MIME.
        (PDF_BYTES, "job.txt", "text/plain", ("pdf", "application/pdf")),
        (PDF_BYTES, "job", None, ("pdf", "application/pdf")),
        (
            DOCX,
            "role.zip",
            "application/zip",
            ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ),
        (
            XLSX,
            "roles.bin",
            None,
            ("tabular", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ),
        (_zip({"a.txt": b"x"}), "a.zip", None, ("unknown", "application/zip")),
        (PNG, "photo.pdf", "application/pdf", ("image", "image/png")),
        (
            b"PAR1" + b"\x00" * 20 + b"PAR1",
            "t.parquet",
            None,
            ("tabular", "application/vnd.apache.parquet"),
        ),
        # Text: specific declared MIME, then the extension.
        (b"title,remote\nEngineer,yes\n", "roles.csv", "text/plain", ("tabular", "text/csv")),
        (b"title,remote\nEngineer,yes\n", "roles.txt", "text/csv", ("tabular", "text/csv")),
        (
            b"title\tremote\nEngineer\tyes\n",
            "roles.tsv",
            None,
            ("tabular", "text/tab-separated-values"),
        ),
        (b"# Heading\n\nSome text.\n", "jd.md", "text/plain", ("text", "text/markdown")),
        (b"<html><body>Hi</body></html>", "jd.html", None, ("text", "text/html")),
        (b'{"a": 1}', "x.json", None, ("text", "application/json")),
        (b"print('hi')\n", "x.py", None, ("text", "text/x-python")),
        (
            "R\u00e9sum\u00e9 \u2013 na\u00efve text, with commas.\n".encode(),
            "notes",
            None,
            ("text", "text/plain"),
        ),
        # Comma-separated lines without a .csv name still look tabular.
        (b"a,b,c\n1,2,3\n4,5,6\n", "data", None, ("tabular", "text/csv")),
        (
            b"\x00\x01\x02\xff\xfe" * 20,
            "blob.txt",
            "text/plain",
            ("unknown", "application/octet-stream"),
        ),
        (b"", "empty.txt", "text/plain", ("unknown", "application/octet-stream")),
    ],
)
def test_classify(data: bytes, filename: str, mime: str | None, expected: tuple[str, str]) -> None:
    c = classify(data, filename, mime)
    assert (c.modality, c.mime) == expected


def test_classify_reports_extension() -> None:
    assert classify(PDF_BYTES, "Job.Spec.PDF", None).ext == "pdf"
    assert classify(b"hello", "noext", None).ext == ""


def test_classify_audio_video() -> None:
    wav = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 32
    assert classify(wav, "a.wav", None).modality == "audio"
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 32
    assert classify(mp4, "v.mp4", None).modality == "video"


# --- registry ---------------------------------------------------------------------------


def test_registry_routes_by_modality_and_falls_back() -> None:
    reg = ExtractorRegistry()
    text = Classification(modality="text", mime="text/plain", ext="txt")
    assert isinstance(reg.route(text), FallbackExtractor)
    ex = ChunkingExtractor()
    reg.register(ex)
    assert reg.route(text) is ex
    assert isinstance(reg.route(Classification("pdf", "application/pdf", "pdf")), FallbackExtractor)


def test_module_level_register_and_route() -> None:
    from app.ingestion import registry as registry_module

    unknown = Classification(modality="unknown", mime="application/octet-stream", ext="")
    assert isinstance(registry_module.route(unknown), FallbackExtractor)
    assert isinstance(registry_module.default_registry, ExtractorRegistry)


async def test_stale_claim_cannot_complete_or_fail_a_reclaimed_job(
    client: httpx.AsyncClient,
    database_url: str,
    maker: async_sessionmaker[AsyncSession],
    tenant: tuple[uuid.UUID, str],
) -> None:
    _, key = tenant
    await upload(client, key, unique_text())
    async with maker() as db:
        stale = await queue.claim(db, "w-slow")
    assert stale is not None
    await expire_backoff(database_url)
    async with maker() as db:
        current = await queue.claim(db, "w-new")
    assert current is not None and current.id == stale.id and current.attempts == 2

    async with maker() as db:
        assert await queue.complete(db, stale) is False
        assert await queue.fail(db, stale, RuntimeError("late")) is None
    rows = await db_fetch(database_url, "SELECT status, attempts FROM ingestion_jobs")
    assert (rows[0]["status"], rows[0]["attempts"]) == ("running", 2)
    async with maker() as db:
        assert await queue.complete(db, current) is True
