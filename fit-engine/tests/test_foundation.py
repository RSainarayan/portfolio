"""Task 2 foundation: config, auth, logging, schema."""

from __future__ import annotations

import io
import json
import logging
import secrets
import uuid

import asyncpg
import httpx
import pytest
from alembic import command
from fastapi import FastAPI
from pydantic import SecretStr
from sqlalchemy.exc import IntegrityError

from app.core.config import DEMO_API_KEY_PLACEHOLDER, ConfigError, Settings
from app.core.context import ToolContext
from app.core.logging import JsonFormatter
from app.core.security import hash_api_key
from app.db.models import (
    Document,
    DocumentStatus,
    IngestionJob,
    JobStatus,
    Tenant,
)
from app.main import create_app
from tests.conftest import _asyncpg_dsn, alembic_config

EXPECTED_TABLES = {
    "tenants",
    "documents",
    "conversations",
    "messages",
    "message_attachments",
    "content_chunks",
    "tabular_tables",
    "ingestion_jobs",
}


async def _tables(url: str) -> set[str]:
    conn = await asyncpg.connect(_asyncpg_dsn(url))
    try:
        rows = await conn.fetch(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
        )
        return {r["tablename"] for r in rows}
    finally:
        await conn.close()


# --- migrations -------------------------------------------------------------


async def test_migration_upgrade_and_downgrade(empty_database_url: str) -> None:
    cfg = alembic_config(empty_database_url)
    # alembic's env.py runs its own event loop, so call it from a thread.
    import asyncio

    await asyncio.to_thread(command.upgrade, cfg, "head")
    tables = await _tables(empty_database_url)
    assert tables >= EXPECTED_TABLES
    assert "alembic_version" in tables

    conn = await asyncpg.connect(_asyncpg_dsn(empty_database_url))
    try:
        version = await conn.fetchval("SELECT version_num FROM alembic_version")
        assert version == "0003_active_cv"
        col = await conn.fetchrow(
            """SELECT format_type(a.atttypid, a.atttypmod) AS t, a.attnotnull AS nn
               FROM pg_attribute a WHERE a.attrelid = 'content_chunks'::regclass
               AND a.attname = 'embedding'"""
        )
        assert col["t"] == "vector(384)"
        assert col["nn"] is False
        generated = await conn.fetchval(
            """SELECT is_generated FROM information_schema.columns
               WHERE table_name = 'content_chunks' AND column_name = 'tsv'"""
        )
        assert generated == "ALWAYS"
        gin = await conn.fetchval(
            """SELECT count(*) FROM pg_indexes WHERE tablename = 'content_chunks'
               AND indexdef ILIKE '%USING gin (tsv)%'"""
        )
        assert gin == 1
        lease = await conn.fetchval(
            """SELECT data_type FROM information_schema.columns
               WHERE table_name = 'ingestion_jobs' AND column_name = 'lease_until'"""
        )
        assert lease == "timestamp with time zone"
        fit = await conn.fetchrow(
            """SELECT data_type, is_nullable FROM information_schema.columns
               WHERE table_name = 'messages' AND column_name = 'fit_reports'"""
        )
        assert fit["data_type"] == "jsonb"
        assert fit["is_nullable"] == "YES"
    finally:
        await conn.close()

    await asyncio.to_thread(command.downgrade, cfg, "base")
    tables = await _tables(empty_database_url)
    assert not (EXPECTED_TABLES & tables)

    # A second upgrade after downgrade must succeed (clean round trip).
    await asyncio.to_thread(command.upgrade, cfg, "head")
    assert await _tables(empty_database_url) >= EXPECTED_TABLES


def test_enums_match_global_constraints() -> None:
    assert [s.value for s in DocumentStatus] == [
        "UPLOADED",
        "PROCESSING",
        "INDEXED",
        "METADATA_ONLY",
        "UNSUPPORTED_PREVIEW_ONLY",
        "FAILED",
    ]
    assert [s.value for s in JobStatus] == ["queued", "running", "done", "failed", "dead"]


# --- settings ---------------------------------------------------------------


def test_settings_defaults_match_global_constraints() -> None:
    s = Settings(_env_file=None)  # type: ignore[call-arg]
    assert s.max_upload_bytes == 25 * 1024 * 1024
    assert s.extraction_timeout_seconds == 60
    assert s.max_pdf_pages == 500
    assert s.max_sheet_rows == 100_000
    assert s.max_sheet_columns == 200
    assert s.max_zip_decompressed_bytes == 200 * 1024 * 1024
    assert s.sql_statement_timeout_seconds == 5
    assert s.sql_result_row_cap == 1000
    assert s.orchestrator_max_steps == 8
    assert s.chat_attachment_wait_seconds == 30
    assert s.fit_report_max_requirements == 8
    assert s.fit_report_max_job_descriptions == 5
    assert s.job_max_attempts == 3
    assert s.embedding_model == "BAAI/bge-small-en-v1.5"
    assert s.embedding_dimensions == 384
    assert s.rrf_k == 60
    assert s.primary_model == "claude-haiku-5-5"
    assert s.fallback_model == "gemini-3.5-flash-lite"
    assert s.first_token_timeout_seconds == 8
    assert s.vector_store == "pgvector"
    assert s.embedder == "fastembed"
    assert s.embedding_cache_dir == "data/models"
    assert s.default_cv_path == "data/candidate/default_cv.json"


async def test_startup_refuses_placeholder_key(database_url: str) -> None:
    s = Settings(
        _env_file=None,  # type: ignore[call-arg]
        database_url=database_url,
        demo_api_key=SecretStr(DEMO_API_KEY_PLACEHOLDER),
    )
    application = create_app(s)
    with pytest.raises(ConfigError):
        async with application.router.lifespan_context(application):
            pass


def test_env_example_uses_the_refused_placeholder() -> None:
    from tests.conftest import PROJECT_ROOT

    text = (PROJECT_ROOT / ".env.example").read_text()
    assert f"DEMO_API_KEY={DEMO_API_KEY_PLACEHOLDER}" in text.splitlines()


# --- health and auth ---------------------------------------------------------


async def test_health_ok_and_request_id_header(client: httpx.AsyncClient) -> None:
    r1 = await client.get("/health")
    r2 = await client.get("/health")
    assert r1.status_code == 200
    assert r1.json() == {"status": "ok"}
    assert r1.headers["X-Request-ID"]
    assert r1.headers["X-Request-ID"] != r2.headers["X-Request-ID"]


async def test_missing_key_is_401(client: httpx.AsyncClient) -> None:
    r = await client.get("/v1/me")
    assert r.status_code == 401
    assert r.headers["WWW-Authenticate"] == "Bearer"


async def test_unknown_key_is_401(client: httpx.AsyncClient) -> None:
    r = await client.get(
        "/v1/me", headers={"Authorization": f"Bearer {secrets.token_urlsafe(32)}"}
    )
    assert r.status_code == 401


async def test_demo_key_resolves_tenant(
    app: FastAPI, client: httpx.AsyncClient, demo_key: str
) -> None:
    r = await client.get("/v1/me", headers={"Authorization": f"Bearer {demo_key}"})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "demo"
    uuid.UUID(body["tenant_id"])

    # Only the SHA-256 hex of the key is stored.
    async with app.state.sessionmaker() as db:
        tenant = await db.get(Tenant, uuid.UUID(body["tenant_id"]))
        assert tenant is not None
        assert tenant.key_sha256 == hash_api_key(demo_key)
        assert len(tenant.key_sha256) == 64


async def test_demo_seed_is_idempotent(settings: Settings, demo_key: str) -> None:
    for _ in range(2):
        application = create_app(settings)
        async with application.router.lifespan_context(application):
            pass
    application = create_app(settings)
    async with application.router.lifespan_context(application):
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            r = await c.get("/v1/me", headers={"Authorization": f"Bearer {demo_key}"})
            assert r.status_code == 200


# --- logging -----------------------------------------------------------------


async def test_request_log_is_json_with_ids_and_no_body(
    client: httpx.AsyncClient, demo_key: str
) -> None:
    buf = io.StringIO()
    handler = logging.StreamHandler(buf)
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("app")
    logger.addHandler(handler)
    try:
        marker = "SECRET-BODY-MARKER-" + secrets.token_hex(4)
        r = await client.request(
            "GET",
            "/v1/me",
            headers={"Authorization": f"Bearer {demo_key}"},
            content=marker.encode(),
        )
        assert r.status_code == 200
    finally:
        logger.removeHandler(handler)

    lines = [ln for ln in buf.getvalue().splitlines() if ln.strip()]
    assert lines, "expected at least one log line during the request"
    records = [json.loads(ln) for ln in lines]
    request_logs = [rec for rec in records if rec.get("request_id")]
    assert request_logs
    access = [rec for rec in request_logs if rec.get("path") == "/v1/me"]
    assert access
    rec = access[-1]
    assert rec["request_id"] == r.headers["X-Request-ID"]
    assert rec["tenant_id"] == r.json()["tenant_id"]
    assert rec["status"] == 200
    raw = buf.getvalue()
    assert marker not in raw
    assert demo_key not in raw


# --- schema constraints --------------------------------------------------------


async def test_unique_doc_id_file_hash(app: FastAPI) -> None:
    file_hash = "a" * 64
    async with app.state.sessionmaker() as db:
        tenant = Tenant(name=f"t-{secrets.token_hex(4)}", key_sha256=secrets.token_hex(32))
        db.add(tenant)
        await db.flush()
        doc = Document(
            tenant_id=tenant.id,
            filename="jd.pdf",
            content_type="application/pdf",
            size_bytes=10,
            file_hash=file_hash,
        )
        db.add(doc)
        await db.flush()
        assert doc.status == DocumentStatus.UPLOADED
        job = IngestionJob(tenant_id=tenant.id, doc_id=doc.id, file_hash=file_hash)
        db.add(job)
        await db.flush()
        assert job.status == JobStatus.QUEUED
        assert job.max_attempts == 3
        assert job.attempts == 0
        db.add(IngestionJob(tenant_id=tenant.id, doc_id=doc.id, file_hash=file_hash))
        with pytest.raises(IntegrityError):
            await db.flush()
        await db.rollback()


async def test_tool_context_fields(app: FastAPI, settings: Settings) -> None:
    async with app.state.sessionmaker() as db:
        tid = uuid.uuid4()
        ctx = ToolContext(tenant_id=tid, request_id="r1", db=db, settings=settings)
        assert ctx.tenant_id == tid
        with pytest.raises(AttributeError):
            ctx.tenant_id = uuid.uuid4()  # type: ignore[misc]


# --- Task 2 review carry-overs ------------------------------------------------


async def test_sql_errors_hide_bound_parameters(settings: Settings) -> None:
    from sqlalchemy import text

    from app.db.session import create_engine

    engine = create_engine(settings)
    marker = "ROW-VALUE-MARKER-" + secrets.token_hex(4)
    try:
        async with engine.connect() as conn:
            with pytest.raises(Exception) as excinfo:
                await conn.execute(text("SELECT CAST(:v AS integer)"), {"v": marker})
    finally:
        await engine.dispose()
    rendered = str(excinfo.value)
    assert "hide_parameters=True" in rendered
    assert f"'{marker}'" not in rendered.split("[SQL:")[-1]


async def test_request_context_is_reset_after_request(client: httpx.AsyncClient) -> None:
    from app.core.logging import current_log_context

    assert current_log_context() is None
    await client.get("/health")
    assert current_log_context() is None


def test_default_database_url_matches_env_example() -> None:
    from tests.conftest import PROJECT_ROOT

    default = Settings.model_fields["database_url"].default
    assert ":fit-local-dev-only@" in default
    text = (PROJECT_ROOT / ".env.example").read_text()
    assert "POSTGRES_PASSWORD=fit-local-dev-only" in text


def test_dockerfile_builds_without_unpinned_build_deps() -> None:
    from tests.conftest import PROJECT_ROOT

    dockerfile = (PROJECT_ROOT / "Dockerfile").read_text()
    assert "pip install -r requirements-build.lock" in dockerfile
    assert "pip install --no-deps --no-build-isolation ." in dockerfile
    build_lock = (PROJECT_ROOT / "requirements-build.lock").read_text()
    assert "hatchling==1.33.0" in build_lock
    for line in build_lock.splitlines():
        if line and not line.startswith((" ", "#")):
            assert "==" in line, line
