"""Write chunks and their vectors (shared by the worker and the CV loader)."""

from __future__ import annotations

import uuid

from sqlalchemy import delete, insert, select

from app.core.context import ToolContext
from app.db.models import ContentChunk
from app.ingestion.types import ChunkIn
from app.search.vector_store import VectorStore


async def replace_chunks(
    ctx: ToolContext,
    document_id: uuid.UUID,
    chunks: list[ChunkIn],
    vectors: list[list[float]] | None,
    vector_store: VectorStore | None,
) -> list[uuid.UUID]:
    """Delete the document's chunks (and their vectors), insert `chunks` with
    `chunk_index` = list position, then store `vectors` (same order) through
    `vector_store`. No commit. Returns the new chunk ids."""
    if vectors is not None and len(vectors) != len(chunks):
        raise ValueError("one vector per chunk expected")
    if vector_store is not None:
        old = list(
            await ctx.db.scalars(
                select(ContentChunk.id).where(
                    ContentChunk.document_id == document_id,
                    ContentChunk.tenant_id == ctx.tenant_id,
                )
            )
        )
        await vector_store.delete(ctx, old)
    await ctx.db.execute(delete(ContentChunk).where(ContentChunk.document_id == document_id))
    if not chunks:
        return []
    ids = [uuid.uuid4() for _ in chunks]
    await ctx.db.execute(
        insert(ContentChunk),
        [
            {
                "id": chunk_id,
                "tenant_id": ctx.tenant_id,
                "document_id": document_id,
                "chunk_index": i,
                "text": chunk.text,
                "locator": chunk.locator,
            }
            for i, (chunk_id, chunk) in enumerate(zip(ids, chunks, strict=True))
        ],
    )
    if vectors is not None and vector_store is not None:
        await vector_store.upsert(ctx, list(zip(ids, vectors, strict=True)))
    return ids
