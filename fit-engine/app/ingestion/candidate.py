"""The candidate CV: the default export loaded at startup, and the tenant's
"active" CV that fit reports are scored against.

The active CV is `tenants.active_cv_id` (migration 0003): one per tenant by
construction, cleared automatically if that document is deleted.

- `load_default_cv` turns the portfolio's privacy-gated export
  (`data/candidate/default_cv.json`) into a role=cv document with one chunk per
  passage. Idempotent: the document is keyed by the file's SHA-256, like uploads.
- An uploaded role=cv document becomes active once the worker has INDEXED it
  (a failed parse never displaces a working CV). Re-uploading bytes the tenant
  already has, with role=cv, promotes that document (see `documents.store_upload`).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import cast, select, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.context import ToolContext
from app.db.models import Document, DocumentRole, DocumentStatus, Tenant
from app.ingestion.indexing import replace_chunks
from app.ingestion.types import ChunkIn
from app.search.embeddings import Embedder, build_embedder, embed_texts
from app.search.vector_store import PgVectorStore, VectorStore

logger = logging.getLogger("app.ingestion.candidate")

DEFAULT_CV_FILENAME = "default_cv.json"
SUPPORTED_EXPORT_VERSION = 1


class InvalidCvExportError(ValueError):
    """The CV export file does not have the expected shape."""


async def get_active_cv_id(ctx: ToolContext) -> uuid.UUID | None:
    return await ctx.db.scalar(select(Tenant.active_cv_id).where(Tenant.id == ctx.tenant_id))


CV_REQUESTED_AT = "cv_requested_at"


def cv_stamp(requested_at: datetime | None = None) -> dict[str, str]:
    """Metadata marking when a document was asked to become the CV."""
    return {CV_REQUESTED_AT: (requested_at or datetime.now(UTC)).isoformat()}


def requested_at_of(doc: Document) -> datetime | None:
    raw = (doc.doc_metadata or {}).get(CV_REQUESTED_AT)
    try:
        return datetime.fromisoformat(raw) if isinstance(raw, str) else None
    except ValueError:
        return None


async def may_displace_active_cv(db: AsyncSession, doc: Document) -> bool:
    """Newest request wins: `doc` (asked to be the CV, stamped at upload or
    promotion) may become active unless the current active CV was requested
    later. An unstamped document never activates itself."""
    mine = requested_at_of(doc)
    if mine is None:
        return False
    active_id = await db.scalar(select(Tenant.active_cv_id).where(Tenant.id == doc.tenant_id))
    if active_id is None or active_id == doc.id:
        return True
    active = await db.get(Document, active_id)
    if active is None:
        return True
    theirs = requested_at_of(active) or active.created_at
    return theirs <= mine


async def activate_cv(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    doc_id: uuid.UUID,
    *,
    requested_at: datetime | None = None,
) -> None:
    """Make the tenant's document `doc_id` its active CV (role becomes cv).

    Stamps `cv_requested_at` (now, unless given) for newest-wins comparisons.
    Raises LookupError if the tenant has no such document. No commit.
    """
    found = await db.scalar(
        update(Document)
        .where(Document.id == doc_id, Document.tenant_id == tenant_id)
        .values(
            role=DocumentRole.CV,
            doc_metadata=Document.doc_metadata.op("||")(cast(cv_stamp(requested_at), JSONB)),
        )
        .returning(Document.id)
        .execution_options(synchronize_session="fetch")
    )
    if found is None:
        raise LookupError("document not found")
    await db.execute(update(Tenant).where(Tenant.id == tenant_id).values(active_cv_id=doc_id))
    logger.info("active cv set", extra={"doc_id": str(doc_id)})


async def set_active_cv(ctx: ToolContext, doc_id: uuid.UUID) -> None:
    """One active role=cv document per tenant; this one replaces the previous.

    Raises LookupError for another tenant's (or a missing) document. No commit:
    the caller commits.
    """
    await activate_cv(ctx.db, ctx.tenant_id, doc_id)


def _read_passages(raw: bytes) -> tuple[dict[str, Any], list[dict[str, str]]]:
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise InvalidCvExportError("CV export is not valid JSON") from exc
    if not isinstance(payload, dict) or payload.get("version") != SUPPORTED_EXPORT_VERSION:
        raise InvalidCvExportError("unsupported CV export version")
    passages = payload.get("passages")
    if not isinstance(passages, list) or not passages:
        raise InvalidCvExportError("CV export has no passages")
    seen: set[str] = set()
    for p in passages:
        if not isinstance(p, dict) or not all(
            isinstance(p.get(k), str) and p[k].strip() for k in ("id", "sectionId", "text")
        ):
            raise InvalidCvExportError("CV passage needs non-empty id, sectionId and text")
        if p["id"] in seen:
            raise InvalidCvExportError("duplicate CV passage id")
        seen.add(p["id"])
    return payload, passages


async def _existing(ctx: ToolContext, file_hash: str) -> Document | None:
    return await ctx.db.scalar(
        select(Document).where(Document.tenant_id == ctx.tenant_id, Document.file_hash == file_hash)
    )


async def _activate_if_none(ctx: ToolContext, doc_id: uuid.UUID) -> None:
    if await get_active_cv_id(ctx) is None:
        await activate_cv(ctx.db, ctx.tenant_id, doc_id)


async def load_default_cv(
    ctx: ToolContext,
    path: str | Path,
    *,
    embedder: Embedder | None = None,
    vector_store: VectorStore | None = None,
) -> Document:
    """Create (once) the role=cv document for the CV export at `path` and make
    it the active CV if the tenant has none. Commits. Returns the document.

    One INDEXED chunk per passage, in file order, with locator
    ``{"section": sectionId, "passage_id": id}``, embedded before anything is
    written (off the event loop). Calling it again returns the same document.
    """
    started = time.perf_counter()
    raw = await asyncio.to_thread(Path(path).read_bytes)
    file_hash = hashlib.sha256(raw).hexdigest()

    existing = await _existing(ctx, file_hash)
    if existing is not None:
        await _activate_if_none(ctx, existing.id)
        await ctx.db.commit()
        await ctx.db.refresh(existing)
        return existing

    payload, passages = _read_passages(raw)
    chunks = [
        ChunkIn(text=p["text"], locator={"section": p["sectionId"], "passage_id": p["id"]})
        for p in passages
    ]
    embedder = embedder if embedder is not None else build_embedder(ctx.settings)
    vectors = await embed_texts(embedder, [c.text for c in chunks])

    doc_id = await ctx.db.scalar(
        insert(Document)
        .values(
            tenant_id=ctx.tenant_id,
            filename=DEFAULT_CV_FILENAME,
            content_type="application/json",
            size_bytes=len(raw),
            file_hash=file_hash,
            storage_key=None,
            status=DocumentStatus.INDEXED,
            role=DocumentRole.CV,
            modality="text",
            doc_kind="candidate_cv",
            doc_metadata={
                "source": "default_cv",
                "export_version": payload["version"],
                "exported_at": payload.get("exported_at"),
                "passages": len(passages),
            },
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "file_hash"])
        .returning(Document.id)
    )
    if doc_id is None:
        # Another process (a second API replica) created it first.
        await ctx.db.rollback()
        winner = await _existing(ctx, file_hash)
        if winner is None:  # pragma: no cover - deleted in between
            raise LookupError("default CV vanished")
        return winner

    store = vector_store if vector_store is not None else PgVectorStore()
    await replace_chunks(ctx, doc_id, chunks, vectors, store)
    await _activate_if_none(ctx, doc_id)
    await ctx.db.commit()
    doc = await ctx.db.get(Document, doc_id, populate_existing=True)
    if doc is None:  # pragma: no cover - deleted between commit and read
        raise LookupError("default CV not found after load")
    logger.info(
        "default cv loaded",
        extra={
            "doc_id": str(doc_id),
            "chunks": len(chunks),
            "duration_ms": round((time.perf_counter() - started) * 1000, 2),
        },
    )
    return doc


async def ensure_default_cv(ctx: ToolContext, path: str | Path) -> Document | None:
    """Startup hook: load the default CV only if the tenant has no active CV."""
    if await get_active_cv_id(ctx) is not None:
        return None
    return await load_default_cv(ctx, path)
