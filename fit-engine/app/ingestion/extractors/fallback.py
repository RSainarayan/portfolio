"""Used when no extractor handles a file: keep it, describe it, don't index it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from app.db.models import DocumentStatus
from app.ingestion.types import ExtractResult

if TYPE_CHECKING:
    from app.core.context import ToolContext
    from app.db.models import Document

MAGIC_HEADER_BYTES = 16


class FallbackExtractor:
    modalities: frozenset[str] = frozenset()

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        mime = (doc.doc_metadata or {}).get("detected_mime") or doc.content_type
        mime = mime or "application/octet-stream"
        return ExtractResult(
            status=DocumentStatus.UNSUPPORTED_PREVIEW_ONLY,
            detail=f"No extractor for this file type ({mime}); stored but not searchable",
            metadata={
                "size_bytes": len(data),
                "mime": mime,
                "magic_hex": data[:MAGIC_HEADER_BYTES].hex(),
            },
        )
