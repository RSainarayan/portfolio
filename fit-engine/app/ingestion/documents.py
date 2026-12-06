"""Document lifecycle shared by the REST API (and later chat attachments/MCP):
store an upload, deduplicate it, queue it, and delete it everywhere.
"""

from __future__ import annotations

import hashlib
import logging
import re
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Protocol

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document, DocumentRole, DocumentStatus, TabularTable
from app.ingestion import queue
from app.ingestion.candidate import activate_cv, cv_stamp
from app.storage.base import ObjectStorage, object_key

logger = logging.getLogger("app.ingestion.documents")

READ_CHUNK_BYTES = 1024 * 1024
_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


class UploadTooLargeError(Exception):
    """The upload is bigger than the configured limit."""


class AsyncReadable(Protocol):
    async def read(self, size: int = -1) -> bytes: ...


async def read_capped(source: AsyncReadable, limit: int) -> bytes:
    """Read at most `limit` bytes; raise as soon as byte `limit + 1` is seen.

    Never asks the source for more than `limit + 1` bytes in total.
    """
    buf = bytearray()
    while True:
        want = min(READ_CHUNK_BYTES, limit + 1 - len(buf))
        piece = await source.read(want)
        if not piece:
            return bytes(buf)
        buf += piece
        if len(buf) > limit:
            raise UploadTooLargeError


def clean_filename(name: str | None) -> str:
    """Display name only (it never reaches a path): basename, no control chars."""
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1]
    base = "".join(ch for ch in base if unicodedata.category(ch)[0] != "C").strip()
    return base[:255] or "upload"


@dataclass(frozen=True, slots=True)
class StoredUpload:
    document: Document
    created: bool  # False: same bytes were already uploaded by this tenant
    requeued: bool = False  # existing FAILED document queued for another run


async def _existing(db: AsyncSession, tenant_id: uuid.UUID, file_hash: str) -> Document | None:
    return await db.scalar(
        select(Document).where(Document.tenant_id == tenant_id, Document.file_hash == file_hash)
    )


async def store_upload(
    db: AsyncSession,
    storage: ObjectStorage,
    *,
    tenant_id: uuid.UUID,
    data: bytes,
    filename: str | None,
    declared_mime: str | None,
    role: DocumentRole = DocumentRole.OTHER,
    conversation_id: uuid.UUID | None = None,
    max_attempts: int = 3,
) -> StoredUpload:
    """Store bytes, create the document and queue it, or return the tenant's
    existing document for the same bytes (no new job). Commits.

    For an existing document: if it FAILED, it is queued again (status back
    to UPLOADED); with role=cv it is promoted to the tenant's CV (active at
    once if already INDEXED, otherwise when the worker indexes it).
    """
    file_hash = hashlib.sha256(data).hexdigest()
    existing = await _existing(db, tenant_id, file_hash)
    if existing is not None:
        return await _reuse_existing(db, existing, role=role, max_attempts=max_attempts)

    doc_id = uuid.uuid4()
    key = object_key(tenant_id, doc_id, file_hash)
    await storage.put(key, data, declared_mime)
    try:
        inserted = await db.scalar(
            insert(Document)
            .values(
                id=doc_id,
                tenant_id=tenant_id,
                filename=clean_filename(filename),
                content_type=declared_mime[:255] if declared_mime else None,
                size_bytes=len(data),
                file_hash=file_hash,
                storage_key=key,
                status=DocumentStatus.UPLOADED,
                role=role,
                conversation_id=conversation_id,
                doc_metadata=cv_stamp() if role == DocumentRole.CV else {},
            )
            .on_conflict_do_nothing(index_elements=["tenant_id", "file_hash"])
            .returning(Document.id)
        )
        if inserted is None:
            # Lost a race with an identical concurrent upload.
            await db.rollback()
            await storage.delete(key)
            race_winner = await _existing(db, tenant_id, file_hash)
            if race_winner is None:  # pragma: no cover - deleted in between
                raise LookupError("duplicate document vanished")
            return StoredUpload(race_winner, created=False)
        await queue.enqueue(db, doc_id, file_hash, max_attempts=max_attempts)
        await db.commit()
    except BaseException:
        await db.rollback()
        await storage.delete(key)
        raise

    document = await db.get(Document, doc_id)
    if document is None:  # pragma: no cover - deleted between commit and read
        raise LookupError("document not found after upload")
    logger.info(
        "document uploaded",
        extra={"doc_id": str(doc_id), "size_bytes": len(data), "status": document.status},
    )
    return StoredUpload(document, created=True)


async def _reuse_existing(
    db: AsyncSession, doc: Document, *, role: DocumentRole, max_attempts: int
) -> StoredUpload:
    requeued = False
    changed = False
    if (
        doc.status == DocumentStatus.FAILED
        and doc.storage_key
        and await queue.requeue(db, doc.id, doc.file_hash, max_attempts=max_attempts)
    ):
        doc.status = DocumentStatus.UPLOADED
        doc.status_detail = None
        requeued = changed = True
    if role == DocumentRole.CV:
        if doc.status == DocumentStatus.INDEXED:
            await activate_cv(db, doc.tenant_id, doc.id)
        else:
            doc.role = DocumentRole.CV  # the worker activates it once INDEXED
            doc.doc_metadata = {**(doc.doc_metadata or {}), **cv_stamp()}
        changed = True
    if changed:
        await db.commit()
        await db.refresh(doc)
        logger.info(
            "duplicate upload reused",
            extra={"doc_id": str(doc.id), "status": doc.status, "requeued": requeued},
        )
    return StoredUpload(doc, created=False, requeued=requeued)


async def get_document(
    db: AsyncSession, tenant_id: uuid.UUID, doc_id: uuid.UUID
) -> Document | None:
    return await db.scalar(
        select(Document).where(Document.id == doc_id, Document.tenant_id == tenant_id)
    )


async def list_documents(
    db: AsyncSession, tenant_id: uuid.UUID, *, limit: int = 100
) -> list[Document]:
    result = await db.scalars(
        select(Document)
        .where(Document.tenant_id == tenant_id)
        .order_by(Document.created_at.desc(), Document.id)
        .limit(limit)
    )
    return list(result)


def _quote_identifier(name: str) -> str:
    if not _IDENTIFIER.match(name):
        raise ValueError("unexpected identifier in tabular catalogue")
    return f'"{name}"'


async def delete_document(
    db: AsyncSession, storage: ObjectStorage, tenant_id: uuid.UUID, doc_id: uuid.UUID
) -> bool:
    """Delete a tenant's document: its SQL tables, rows (chunks + vectors,
    jobs, catalogue and attachments cascade) and the stored object. Commits.

    Returns False if the tenant has no such document.
    """
    doc = await get_document(db, tenant_id, doc_id)
    if doc is None:
        return False
    key = doc.storage_key
    tables = (
        await db.execute(
            select(TabularTable.schema_name, TabularTable.table_name).where(
                TabularTable.document_id == doc_id, TabularTable.tenant_id == tenant_id
            )
        )
    ).all()
    for schema_name, table_name in tables:
        await db.execute(
            text(
                f"DROP TABLE IF EXISTS {_quote_identifier(schema_name)}."
                f"{_quote_identifier(table_name)}"
            )
        )
    await db.execute(delete(Document).where(Document.id == doc_id, Document.tenant_id == tenant_id))
    await db.commit()
    # After the commit: a failed object delete leaves an orphan, never a
    # document pointing at nothing.
    if key:
        try:
            await storage.delete(key)
        except Exception as exc:
            logger.error(
                "storage delete failed",
                extra={"doc_id": str(doc_id), "error_type": type(exc).__name__},
            )
    logger.info("document deleted", extra={"doc_id": str(doc_id), "tables": len(tables)})
    return True
