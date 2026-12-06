"""Vector store seam. pgvector (the `content_chunks.embedding` column) is the
default; Task 7 adds Cloudflare Vectorize behind the same protocol.

Every call is scoped to `ctx.tenant_id`. Calls use `ctx.db` and never commit:
the caller owns the transaction (the worker commits with the job).
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol, cast

from sqlalchemy import Table, bindparam, select, update

from app.core.context import ToolContext
from app.db.models import ContentChunk, Document, DocumentRole

ChunkId = uuid.UUID


@dataclass(frozen=True, slots=True)
class SearchFilter:
    """Restrict a query. Empty fields mean "no restriction" (tenant scope always applies)."""

    document_ids: Sequence[uuid.UUID] | None = None
    roles: Sequence[DocumentRole] | None = None


class VectorStore(Protocol):
    async def upsert(self, ctx: ToolContext, items: list[tuple[ChunkId, list[float]]]) -> None: ...

    async def query(
        self, ctx: ToolContext, vector: list[float], k: int, filter: SearchFilter
    ) -> list[tuple[ChunkId, float]]:
        """Up to `k` (chunk_id, cosine similarity) pairs, best first."""
        ...

    async def delete(self, ctx: ToolContext, chunk_ids: list[ChunkId]) -> None: ...


_table = cast(Table, ContentChunk.__table__)


class PgVectorStore:
    """Vectors live on the chunk row itself (HNSW, cosine)."""

    async def upsert(self, ctx: ToolContext, items: list[tuple[ChunkId, list[float]]]) -> None:
        if not items:
            return
        stmt = (
            update(_table)
            .where(_table.c.id == bindparam("b_id"), _table.c.tenant_id == ctx.tenant_id)
            .values(embedding=bindparam("b_vec"))
        )
        await ctx.db.execute(stmt, [{"b_id": cid, "b_vec": vec} for cid, vec in items])

    async def query(
        self, ctx: ToolContext, vector: list[float], k: int, filter: SearchFilter
    ) -> list[tuple[ChunkId, float]]:
        distance = ContentChunk.embedding.cosine_distance(vector)
        stmt = (
            select(ContentChunk.id, (1 - distance).label("score"))
            .where(ContentChunk.tenant_id == ctx.tenant_id, ContentChunk.embedding.is_not(None))
            .order_by(distance)
            .limit(k)
        )
        if filter.document_ids is not None:
            stmt = stmt.where(ContentChunk.document_id.in_(list(filter.document_ids)))
        if filter.roles is not None:
            stmt = stmt.join(Document, Document.id == ContentChunk.document_id).where(
                Document.tenant_id == ctx.tenant_id, Document.role.in_(list(filter.roles))
            )
        rows = await ctx.db.execute(stmt)
        return [(row.id, float(row.score)) for row in rows]

    async def delete(self, ctx: ToolContext, chunk_ids: list[ChunkId]) -> None:
        if not chunk_ids:
            return
        await ctx.db.execute(
            update(ContentChunk)
            .where(ContentChunk.tenant_id == ctx.tenant_id, ContentChunk.id.in_(chunk_ids))
            .values(embedding=None)
        )
