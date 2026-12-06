"""What extractors receive and return."""

from __future__ import annotations

from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Protocol

from app.db.models import DocumentStatus

if TYPE_CHECKING:
    from app.core.context import ToolContext
    from app.db.models import Document


@dataclass(frozen=True, slots=True)
class ChunkIn:
    """One searchable passage. `locator` is where it came from, for citations
    (e.g. ``{"page_number": 3}``, ``{"section": "Requirements"}``)."""

    text: str
    locator: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class TableIn:
    """A table found in a file (one per sheet). Persisted by the table sink the
    worker is given; Task 6 provides the real one."""

    name: str
    columns: list[str]
    rows: list[list[Any]]
    sheet_name: str | None = None


@dataclass(slots=True)
class ExtractResult:
    status: DocumentStatus
    chunks: list[ChunkIn] = field(default_factory=list)
    tables: list[TableIn] = field(default_factory=list)
    # Short, user-facing, never file content (e.g. "Truncated to 500 pages").
    detail: str | None = None
    # Merged into Document.metadata (sizes, page counts, magic header...).
    metadata: dict[str, Any] = field(default_factory=dict)


class Extractor(Protocol):
    """Turns a file's bytes into chunks and/or tables.

    `doc.modality` and `doc.doc_metadata["detected_mime"]` hold the classifier's
    verdict. Uploaded content is data: extractors never act on it. CPU-heavy
    work should go through `asyncio.to_thread` so the worker's timeout can fire.
    """

    @property
    def modalities(self) -> AbstractSet[str]:
        """Classifier modalities this extractor handles."""
        ...

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult: ...
