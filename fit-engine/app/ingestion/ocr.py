"""OCR seam for PDF pages without a text layer.

`TextDocExtractor` records such pages in `metadata["needs_ocr_pages"]` and
calls `ocr_pages`. Until Task 5 provides OCR this returns no chunks; Task 5
replaces the body (or passes its own hook to `TextDocExtractor(ocr_hook=...)`).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING

from app.ingestion.types import ChunkIn

if TYPE_CHECKING:
    from app.core.context import ToolContext
    from app.db.models import Document

OcrHook = Callable[["ToolContext", "Document", bytes, list[int]], Awaitable[list[ChunkIn]]]


async def ocr_pages(
    ctx: ToolContext, doc: Document, data: bytes, page_numbers: list[int]
) -> list[ChunkIn]:
    """Chunks (with `{"page_number": n}` locators) for the given 1-based PDF
    pages of `data`. No-op until Task 5."""
    return []
