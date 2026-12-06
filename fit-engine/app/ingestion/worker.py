"""Ingestion worker: ``python -m app.ingestion.worker``.

Loop: claim a job -> (superseded? complete, document untouched) -> document
PROCESSING -> classify -> route to an extractor ->
extract + embed under one `extraction_timeout` deadline (embedding in a
thread) -> persist chunks/vectors/tables (+ promote an INDEXED role=cv
document to active CV) -> complete (one transaction). Any error is a failed attempt (retried with
backoff, dead after ``max_attempts``); nothing an extractor does can stop the
loop. SIGTERM/SIGINT: finish the current job, then exit.

Logs carry ids, statuses and timings only: never file names or content.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import os
import signal
import socket
import time
import uuid
from collections.abc import Awaitable, Callable

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings, get_settings, validate_for_startup
from app.core.context import ToolContext
from app.core.logging import configure_logging
from app.db.models import Document, DocumentRole, DocumentStatus, IngestionJob
from app.db.session import create_engine, create_sessionmaker
from app.ingestion import queue
from app.ingestion.candidate import activate_cv, may_displace_active_cv, requested_at_of
from app.ingestion.classifier import classify
from app.ingestion.indexing import replace_chunks
from app.ingestion.registry import ExtractorRegistry, default_registry
from app.ingestion.types import ExtractResult, TableIn
from app.search.embeddings import Embedder, build_embedder, embed_texts
from app.search.vector_store import PgVectorStore, VectorStore
from app.storage import build_storage
from app.storage.base import ObjectStorage

logger = logging.getLogger("app.ingestion.worker")

TableSink = Callable[[ToolContext, Document, list[TableIn]], Awaitable[None]]


class StoredObjectMismatchError(Exception):
    """The stored bytes do not hash to the job's file_hash."""


async def ignore_tables(ctx: ToolContext, doc: Document, tables: list[TableIn]) -> None:
    """Default table sink until Task 6 provides one."""
    if tables:
        logger.warning(
            "tables dropped: no table sink configured",
            extra={"doc_id": str(doc.id), "tables": len(tables)},
        )


async def persist_result(
    ctx: ToolContext,
    doc: Document,
    result: ExtractResult,
    table_sink: TableSink = ignore_tables,
    *,
    vectors: list[list[float]] | None = None,
    vector_store: VectorStore | None = None,
) -> list[uuid.UUID]:
    """Write an extraction into the session (no commit). Returns the chunk ids.

    Chunks replace the document's previous chunks (and their vectors), so
    re-running a job (lease reclaimed, new bytes) never leaves two sets.
    `vectors` (one per chunk, same order) go to `vector_store`; without them
    embeddings stay NULL.
    """
    chunk_ids = await replace_chunks(ctx, doc.id, result.chunks, vectors, vector_store)
    await table_sink(ctx, doc, result.tables)
    doc.status = result.status
    doc.status_detail = result.detail
    doc.doc_metadata = {**(doc.doc_metadata or {}), **result.metadata}
    return chunk_ids


class Worker:
    def __init__(
        self,
        *,
        sessionmaker: async_sessionmaker[AsyncSession],
        storage: ObjectStorage,
        settings: Settings,
        registry: ExtractorRegistry | None = None,
        worker_id: str | None = None,
        table_sink: TableSink = ignore_tables,
        embedder: Embedder | None = None,
        vector_store: VectorStore | None = None,
    ) -> None:
        self.sessionmaker = sessionmaker
        self.storage = storage
        self.settings = settings
        self.registry = registry if registry is not None else default_registry
        self.worker_id = worker_id or f"{socket.gethostname()}-{os.getpid()}"
        self.table_sink = table_sink
        # Lazy: the real model loads on the first embed, never at startup.
        self.embedder = embedder if embedder is not None else build_embedder(settings)
        self.vector_store = vector_store if vector_store is not None else PgVectorStore()

    async def run_once(self) -> bool:
        """Process at most one job. Returns True if a job was claimed."""
        async with self.sessionmaker() as db:
            job = await queue.claim(db, self.worker_id, self.settings.job_lease_seconds)
            if job is None:
                return False
            started = time.perf_counter()
            log = {"job_id": str(job.id), "doc_id": str(job.doc_id), "attempts": job.attempts}
            try:
                outcome = await self._process(db, job)
            except Exception as exc:
                await db.rollback()
                new_status = await queue.fail(db, job, exc)
                logger.warning(
                    "job failed",
                    extra={
                        **log,
                        "status": new_status.value if new_status else "lease_lost",
                        "error_type": type(exc).__name__,
                        "duration_ms": _ms(started),
                    },
                )
            else:
                logger.info("job finished", extra={**log, **outcome, "duration_ms": _ms(started)})
            return True

    async def _process(self, db: AsyncSession, job: IngestionJob) -> dict[str, object]:
        doc = await db.get(Document, job.doc_id)
        if doc is None or doc.tenant_id != job.tenant_id:
            # Deleted meanwhile; its job row is gone with it (cascade).
            done = await queue.complete(db, job)
            return {"status": "document_gone", "completed": done}
        if doc.file_hash != job.file_hash:
            # The document now holds other bytes (their own job does the work).
            # Finish this one without touching the document.
            done = await queue.complete(db, job)
            return {"status": "superseded", "completed": done}

        doc.status = DocumentStatus.PROCESSING
        doc.status_detail = None
        await db.commit()

        if not doc.storage_key:
            raise StoredObjectMismatchError
        data = await self.storage.get(doc.storage_key)
        if hashlib.sha256(data).hexdigest() != job.file_hash:
            raise StoredObjectMismatchError

        classification = classify(data, doc.filename, doc.content_type)
        doc.modality = classification.modality
        doc.doc_metadata = {
            **(doc.doc_metadata or {}),
            "detected_mime": classification.mime,
            "ext": classification.ext,
        }
        extractor = self.registry.route(classification)
        ctx = ToolContext(
            tenant_id=doc.tenant_id,
            request_id=f"job:{job.id}",
            db=db,
            settings=self.settings,
        )
        # One deadline for extract + embed together (the thread keeps running
        # after a timeout, but the job fails and is retried).
        async with asyncio.timeout(self.settings.extraction_timeout_seconds):
            result = await extractor.extract(ctx, doc, data)
            vectors = await embed_texts(self.embedder, [c.text for c in result.chunks])
        await persist_result(
            ctx, doc, result, self.table_sink, vectors=vectors, vector_store=self.vector_store
        )
        if (
            doc.role == DocumentRole.CV
            and result.status == DocumentStatus.INDEXED
            and await may_displace_active_cv(db, doc)
        ):
            await activate_cv(db, doc.tenant_id, doc.id, requested_at=requested_at_of(doc))
        status = result.status.value
        if not await queue.complete(db, job):
            return {"status": "lease_lost"}
        return {
            "status": status,
            "modality": classification.modality,
            "extractor": type(extractor).__name__,
            "chunks": len(result.chunks),
            "tables": len(result.tables),
        }

    async def run(self, stop: asyncio.Event, poll_interval: float | None = None) -> None:
        """Process jobs until `stop` is set; the job in hand is always finished."""
        interval = poll_interval if poll_interval is not None else self.settings.worker_poll_seconds
        logger.info("worker started", extra={"worker_id": self.worker_id})
        while not stop.is_set():
            try:
                busy = await self.run_once()
            except Exception as exc:
                # Database hiccups and the like: log, back off, keep going.
                logger.error("worker loop error", extra={"error_type": type(exc).__name__})
                busy = False
            if not busy and not stop.is_set():
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), timeout=interval)
        logger.info("worker stopped", extra={"worker_id": self.worker_id})


def _ms(started: float) -> float:
    return round((time.perf_counter() - started) * 1000, 2)


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    validate_for_startup(settings)

    # Importing the package registers the available extractors.
    import app.ingestion.extractors  # noqa: F401

    engine = create_engine(settings)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    try:
        worker = Worker(
            sessionmaker=create_sessionmaker(engine),
            storage=build_storage(settings),
            settings=settings,
        )
        await worker.run(stop)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
