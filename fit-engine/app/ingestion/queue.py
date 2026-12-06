"""Postgres-backed ingestion queue.

A job is claimed with ``FOR UPDATE SKIP LOCKED`` and held for a lease. A worker
that dies leaves its job ``running`` with a lease that runs out; the next
``claim`` takes it over. ``attempts`` goes up on every claim and doubles as a
fencing token: ``complete``/``fail`` only touch the job if it is still the same
claim, so a worker that lost its lease cannot overwrite the new owner's work.

Timing uses the database clock (``now()``) so workers need no clock sync.
"""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from typing import Any, cast

from sqlalchemy import CursorResult, and_, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Document, DocumentStatus, IngestionJob, JobStatus

logger = logging.getLogger("app.ingestion.queue")

DEFAULT_LEASE_SECONDS = 120


def backoff_seconds(attempts: int) -> int:
    """Delay before the next try after `attempts` failed attempts: 2, 4, 8..."""
    return int(2**attempts)


def _error_label(err: BaseException | str) -> str:
    # Exception messages can quote file content, so only the type is kept.
    label = err if isinstance(err, str) else type(err).__name__
    return label[:200]


async def enqueue(
    db: AsyncSession,
    doc_id: uuid.UUID,
    file_hash: str,
    *,
    max_attempts: int = 3,
) -> IngestionJob | None:
    """Queue (doc_id, file_hash); None if that pair was already queued.

    Flushes but does not commit, so it can share a transaction with the
    document insert.
    """
    tenant_id = await db.scalar(select(Document.tenant_id).where(Document.id == doc_id))
    if tenant_id is None:
        raise LookupError("document not found")
    stmt = (
        insert(IngestionJob)
        .values(
            tenant_id=tenant_id,
            doc_id=doc_id,
            file_hash=file_hash,
            max_attempts=max_attempts,
        )
        .on_conflict_do_nothing(index_elements=["doc_id", "file_hash"])
        .returning(IngestionJob)
    )
    return (await db.scalars(stmt)).one_or_none()


async def requeue(
    db: AsyncSession,
    doc_id: uuid.UUID,
    file_hash: str,
    *,
    max_attempts: int = 3,
) -> IngestionJob | None:
    """Give (doc_id, file_hash) a fresh run if its job is dead (or missing).

    The dead job row is reset in place (status queued, attempts 0), because
    (doc_id, file_hash) is unique. Returns None if a live or finished job
    already covers the pair. Flushes, does not commit.
    """
    stmt = (
        update(IngestionJob)
        .where(
            IngestionJob.doc_id == doc_id,
            IngestionJob.file_hash == file_hash,
            IngestionJob.status == JobStatus.DEAD,
        )
        .values(
            status=JobStatus.QUEUED,
            attempts=0,
            max_attempts=max_attempts,
            lease_until=None,
            last_error=None,
        )
        .returning(IngestionJob)
        .execution_options(synchronize_session=False, populate_existing=True)
    )
    job = (await db.scalars(stmt)).one_or_none()
    if job is not None:
        return job
    return await enqueue(db, doc_id, file_hash, max_attempts=max_attempts)


async def _bury_lost_jobs(db: AsyncSession) -> None:
    """Expired `running` jobs with no attempts left go dead (doc -> FAILED)."""
    rows = await db.execute(
        update(IngestionJob)
        .where(
            IngestionJob.status == JobStatus.RUNNING,
            IngestionJob.lease_until < func.now(),
            IngestionJob.attempts >= IngestionJob.max_attempts,
        )
        .values(status=JobStatus.DEAD, lease_until=None, last_error="LeaseExpired")
        .returning(
            IngestionJob.id, IngestionJob.doc_id, IngestionJob.file_hash, IngestionJob.attempts
        )
    )
    for job_id, doc_id, file_hash, attempts in rows.all():
        await _mark_document_failed(db, doc_id, file_hash, attempts, "worker stopped responding")
        logger.warning(
            "job dead",
            extra={
                "job_id": str(job_id),
                "doc_id": str(doc_id),
                "attempts": attempts,
                "error_type": "LeaseExpired",
            },
        )


async def _mark_document_failed(
    db: AsyncSession, doc_id: uuid.UUID, file_hash: str, attempts: int, reason: str
) -> None:
    await db.execute(
        update(Document)
        # Only if the document still holds the bytes this job was for.
        .where(Document.id == doc_id, Document.file_hash == file_hash)
        .values(
            status=DocumentStatus.FAILED,
            status_detail=f"Extraction failed after {attempts} attempts ({reason})",
        )
    )


async def claim(
    db: AsyncSession, worker_id: str, lease_s: int = DEFAULT_LEASE_SECONDS
) -> IngestionJob | None:
    """Take the oldest runnable job, or None. Commits.

    Runnable: `queued`, or `failed` whose backoff (`lease_until`) has passed,
    or `running` whose lease has expired (its worker died). The returned job is
    detached from the session (a snapshot), so a later rollback does not expire it.
    """
    await _bury_lost_jobs(db)
    now = func.now()
    candidate = (
        select(IngestionJob.id)
        .where(
            or_(
                and_(
                    IngestionJob.status.in_([JobStatus.QUEUED, JobStatus.FAILED]),
                    or_(IngestionJob.lease_until.is_(None), IngestionJob.lease_until <= now),
                ),
                and_(IngestionJob.status == JobStatus.RUNNING, IngestionJob.lease_until < now),
            ),
            IngestionJob.attempts < IngestionJob.max_attempts,
        )
        .order_by(IngestionJob.created_at, IngestionJob.id)
        .limit(1)
        .with_for_update(skip_locked=True)
        .scalar_subquery()
    )
    stmt = (
        update(IngestionJob)
        .where(IngestionJob.id == candidate)
        .values(
            status=JobStatus.RUNNING,
            attempts=IngestionJob.attempts + 1,
            lease_until=now + timedelta(seconds=lease_s),
        )
        .returning(IngestionJob)
        .execution_options(synchronize_session=False, populate_existing=True)
    )
    job = (await db.scalars(stmt)).one_or_none()
    await db.commit()
    if job is None:
        return None
    db.expunge(job)
    logger.info(
        "job claimed",
        extra={
            "job_id": str(job.id),
            "doc_id": str(job.doc_id),
            "attempts": job.attempts,
            "worker_id": worker_id,
        },
    )
    return job


def _fenced(job: IngestionJob) -> Any:
    return and_(
        IngestionJob.id == job.id,
        IngestionJob.status == JobStatus.RUNNING,
        IngestionJob.attempts == job.attempts,
    )


async def complete(db: AsyncSession, job: IngestionJob) -> bool:
    """Mark the job done and commit everything pending in `db` with it.

    Returns False (and rolls back) if this claim no longer owns the job.
    """
    result = cast(
        CursorResult[Any],
        await db.execute(
            update(IngestionJob)
            .where(_fenced(job))
            .values(status=JobStatus.DONE, lease_until=None, last_error=None)
        ),
    )
    if result.rowcount != 1:
        await db.rollback()
        return False
    await db.commit()
    job.status = JobStatus.DONE
    return True


async def fail(db: AsyncSession, job: IngestionJob, err: BaseException | str) -> JobStatus | None:
    """Record a failed attempt. Commits.

    Retries after ``2**attempts`` seconds; once ``max_attempts`` is reached the
    job is ``dead`` and its document ``FAILED``. Returns the new status, or None
    if this claim no longer owns the job.
    """
    label = _error_label(err)
    values: dict[str, Any] = {"last_error": label}
    if job.attempts >= job.max_attempts:
        new_status = JobStatus.DEAD
        values.update(status=new_status, lease_until=None)
    else:
        new_status = JobStatus.FAILED
        values.update(
            status=new_status,
            lease_until=func.now() + timedelta(seconds=backoff_seconds(job.attempts)),
        )
    result = cast(
        CursorResult[Any],
        await db.execute(update(IngestionJob).where(_fenced(job)).values(**values)),
    )
    if result.rowcount != 1:
        await db.rollback()
        return None
    if new_status is JobStatus.DEAD:
        await _mark_document_failed(db, job.doc_id, job.file_hash, job.attempts, label)
    else:
        await db.execute(
            update(Document)
            .where(Document.id == job.doc_id, Document.file_hash == job.file_hash)
            .values(status_detail=f"Attempt {job.attempts} failed ({label}); will retry")
        )
    await db.commit()
    job.status = new_status
    return new_status
