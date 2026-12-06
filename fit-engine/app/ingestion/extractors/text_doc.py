"""Text documents: PDF (text layer), DOCX, plain text, Markdown, HTML, JSON, XML
and source code.

Parsing runs in a worker thread (`asyncio.to_thread`) so the worker's
extraction timeout can fire. Files that are readable but yield nothing usable
end as METADATA_ONLY with a short reason; nothing from the file is ever put in
a status detail or a log line.
"""

from __future__ import annotations

import asyncio
import io
import re
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass, field
from functools import partial
from typing import TYPE_CHECKING, Any

from app.db.models import DocumentStatus
from app.ingestion import ocr
from app.ingestion.chunking import chunk_segments
from app.ingestion.ocr import OcrHook
from app.ingestion.registry import register
from app.ingestion.types import ChunkIn, ExtractResult

if TYPE_CHECKING:
    from app.core.context import ToolContext
    from app.db.models import Document

Segment = tuple[str, dict[str, Any]]

_MD_HEADING = re.compile(r"^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$")
_BLANK_RUNS = re.compile(r"\n\s*\n(\s*\n)+")
_HTML_DROP = ("script", "style", "noscript", "template", "iframe", "object", "embed", "svg")
_HTML_MIMES = {"text/html", "application/xhtml+xml"}
_XML_MIMES = {"application/xml", "text/xml"}
_MARKDOWN_MIMES = {"text/markdown", "text/x-markdown"}


@dataclass(slots=True)
class _Parsed:
    """What a sync parser hands back to the async extractor."""

    segments: list[Segment] = field(default_factory=list)
    refusal: str | None = None  # set -> METADATA_ONLY with this reason
    details: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)
    needs_ocr_pages: list[int] = field(default_factory=list)


# --- plain text family -------------------------------------------------------------


def _decode(data: bytes) -> str:
    return data.decode("utf-8-sig", errors="replace")


def _markdown_segments(text: str) -> list[Segment]:
    segments: list[Segment] = []
    heading: str | None = None
    lines: list[str] = []

    def flush() -> None:
        body = "\n".join(lines).strip()
        if body:
            segments.append((body, {"section": heading} if heading else {}))

    for line in text.splitlines():
        match = _MD_HEADING.match(line)
        if match:
            flush()
            heading, lines = match.group(1).strip(), [line]
        else:
            lines.append(line)
    flush()
    return segments


def _html_text(text: str) -> str:
    from bs4 import BeautifulSoup, Comment

    soup = BeautifulSoup(text, "html.parser")
    for tag in soup(list(_HTML_DROP)):
        tag.decompose()
    for comment in soup.find_all(string=lambda s: isinstance(s, Comment)):
        comment.extract()
    return _BLANK_RUNS.sub("\n\n", soup.get_text("\n")).strip()


def _xml_parsed(data: bytes) -> _Parsed:
    import defusedxml
    from defusedxml.ElementTree import ParseError, fromstring

    try:
        # No DTD entities, no external references: anything else is refused.
        root = fromstring(data, forbid_dtd=False, forbid_entities=True, forbid_external=True)
    except defusedxml.DefusedXmlException:
        return _Parsed(refusal="XML with entity declarations or external references is not indexed")
    except ParseError:
        return _Parsed(refusal="XML could not be parsed")
    lines = [t.strip() for t in root.itertext() if t.strip()]
    return _Parsed(segments=[("\n".join(lines), {})])


def _parse_text(data: bytes, mime: str) -> _Parsed:
    if mime in _XML_MIMES:
        return _xml_parsed(data)
    text = _decode(data)
    if mime in _HTML_MIMES:
        return _Parsed(segments=[(_html_text(text), {})])
    if mime in _MARKDOWN_MIMES:
        return _Parsed(segments=_markdown_segments(text))
    # Plain text, JSON (kept verbatim) and source code.
    return _Parsed(segments=[(text, {})])


# --- PDF -------------------------------------------------------------------------------


def _parse_pdf(data: bytes, max_pages: int) -> _Parsed:
    from pypdf import PdfReader
    from pypdf.errors import PyPdfError

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            return _Parsed(refusal="PDF is password protected")
        total = len(reader.pages)
    except (PyPdfError, ValueError, KeyError, TypeError, NotImplementedError) as exc:
        return _Parsed(refusal="PDF could not be parsed", metadata={"parse_error": _name(exc)})

    out = _Parsed(metadata={"page_count": total})
    processed = min(total, max_pages)
    out.metadata["pages_processed"] = processed
    if total > max_pages:
        out.details.append(f"Truncated to the first {max_pages} of {total} pages")
    for index in range(processed):
        try:
            text = reader.pages[index].extract_text() or ""
        except Exception:  # one bad page must not sink the document
            text = ""
        if text.strip():
            out.segments.append((text, {"page_number": index + 1}))
        else:
            out.needs_ocr_pages.append(index + 1)
    return out


# --- DOCX ------------------------------------------------------------------------------


def _zip_too_big(data: bytes, cap: int) -> bool | None:
    """True if the members' declared uncompressed sizes exceed `cap`; None if
    this is not a readable zip. Checked before any member is decompressed
    (zipfile never inflates a member past its declared size)."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            return sum(info.file_size for info in zf.infolist()) > cap
    except (zipfile.BadZipFile, ValueError):
        return None


def _docx_blocks(document: Any) -> Iterator[tuple[str, str]]:
    """(kind, text) in body order; kind is "heading" or "text"."""
    from docx.table import Table

    for block in document.iter_inner_content():
        if isinstance(block, Table):
            rows = [" | ".join(c.text.strip() for c in row.cells) for row in block.rows]
            yield "text", "\n".join(r for r in rows if r.strip(" |"))
            continue
        style = (block.style.name if block.style is not None else "") or ""
        kind = "heading" if style.startswith("Heading") or style == "Title" else "text"
        yield kind, block.text


def _parse_docx(data: bytes, zip_cap: int) -> _Parsed:
    too_big = _zip_too_big(data, zip_cap)
    if too_big is None:
        return _Parsed(refusal="DOCX could not be parsed (not a valid zip)")
    if too_big:
        return _Parsed(refusal=f"DOCX decompressed size exceeds the {zip_cap} byte limit")
    import docx

    try:
        document = docx.Document(io.BytesIO(data))
        blocks = list(_docx_blocks(document))
    except Exception as exc:  # malformed package parts of many kinds
        return _Parsed(refusal="DOCX could not be parsed", metadata={"parse_error": _name(exc)})

    out = _Parsed()
    heading: str | None = None
    lines: list[str] = []

    def flush() -> None:
        body = "\n\n".join(x for x in lines if x.strip()).strip()
        if body:
            out.segments.append((body, {"section": heading} if heading else {}))

    for kind, text in blocks:
        if kind == "heading" and text.strip():
            flush()
            heading, lines = text.strip(), [text]
        else:
            lines.append(text)
    flush()
    return out


def _name(exc: BaseException) -> str:
    return type(exc).__name__


# --- extractor -------------------------------------------------------------------------


class TextDocExtractor:
    modalities = frozenset({"text", "pdf", "docx"})

    def __init__(self, *, ocr_hook: OcrHook | None = None) -> None:
        # None: look up `app.ingestion.ocr.ocr_pages` at call time, so Task 5
        # can provide OCR without touching this module.
        self._ocr_hook = ocr_hook

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        settings = ctx.settings
        mime = str((doc.doc_metadata or {}).get("detected_mime") or "text/plain")
        if doc.modality == "pdf":
            parsed = await asyncio.to_thread(_parse_pdf, data, settings.max_pdf_pages)
        elif doc.modality == "docx":
            parsed = await asyncio.to_thread(_parse_docx, data, settings.max_zip_decompressed_bytes)
        else:
            parsed = await asyncio.to_thread(_parse_text, data, mime)

        if parsed.refusal is not None:
            return ExtractResult(
                status=DocumentStatus.METADATA_ONLY,
                detail=parsed.refusal,
                metadata=parsed.metadata,
            )

        chunks = await asyncio.to_thread(
            partial(
                chunk_segments,
                parsed.segments,
                max_tokens=settings.chunk_max_words,
                overlap=settings.chunk_overlap_words,
            )
        )
        metadata = dict(parsed.metadata)
        details = list(parsed.details)
        if doc.modality == "pdf":
            metadata["needs_ocr_pages"] = parsed.needs_ocr_pages
            if parsed.needs_ocr_pages:
                hook = self._ocr_hook or ocr.ocr_pages
                ocr_chunks = await hook(ctx, doc, data, list(parsed.needs_ocr_pages))
                chunks = _by_page(chunks + ocr_chunks)

        if not chunks:
            if parsed.needs_ocr_pages:
                pages = len(parsed.needs_ocr_pages)
                details.append(f"No text layer on {pages} page(s); OCR needed")
            else:
                details.append("No extractable text")
            return ExtractResult(
                status=DocumentStatus.METADATA_ONLY,
                detail="; ".join(details),
                metadata=metadata,
            )
        return ExtractResult(
            status=DocumentStatus.INDEXED,
            chunks=chunks,
            detail="; ".join(details) or None,
            metadata=metadata,
        )


def _by_page(chunks: list[ChunkIn]) -> list[ChunkIn]:
    # Stable: chunks of the same page keep their order.
    return sorted(chunks, key=lambda c: int(c.locator.get("page_number", 0)))


register(TextDocExtractor())
