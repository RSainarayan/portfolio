"""OCR for images and for PDF pages without a text layer.

`pytesseract` drives the system `tesseract` binary; scanned PDF pages are
rendered with `pdf2image` (poppler's `pdftoppm`). Everything here is blocking,
so async callers run it through `asyncio.to_thread`. A shared deadline
(`time.monotonic()` based) is handed to every subprocess call, so a thread that
outlives an `asyncio` timeout still stops on its own: tesseract and poppler are
killed when the deadline passes.

Nothing recognised from a file is ever logged.
"""

from __future__ import annotations

import asyncio
import io
import logging
import shutil
import time
from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING, Any

from app.ingestion.chunking import chunk
from app.ingestion.types import ChunkIn

if TYPE_CHECKING:
    from PIL import Image

    from app.core.context import ToolContext
    from app.db.models import Document

logger = logging.getLogger("app.ingestion.ocr")

OcrHook = Callable[["ToolContext", "Document", bytes, list[int]], Awaitable[list[ChunkIn]]]

_MIN_CALL_SECONDS = 1.0


class OcrError(Exception):
    """Base class for OCR problems that end a document as METADATA_ONLY."""


class OcrUnavailableError(OcrError):
    """The `tesseract` or poppler binary is not installed."""


class ImageTooLargeError(OcrError):
    """The image has more pixels than the configured cap."""


class ImageUnreadableError(OcrError):
    """The bytes are not an image Pillow can decode."""


def tesseract_available() -> bool:
    return shutil.which("tesseract") is not None


def _remaining(deadline: float) -> float:
    left = deadline - time.monotonic()
    if left <= 0:
        raise TimeoutError("OCR deadline exceeded")
    return left


def _open_image(data: bytes, max_pixels: int) -> Image.Image:
    """Open without decoding and check the declared size first. Pillow's own
    global `MAX_IMAGE_PIXELS` is left alone (it is process-wide)."""
    from PIL import Image, UnidentifiedImageError

    try:
        img = Image.open(io.BytesIO(data))
        width, height = img.size
        if width * height > max_pixels:
            raise ImageTooLargeError(f"image exceeds {max_pixels} pixels")
        img.load()
    except ImageTooLargeError:
        raise
    except Image.DecompressionBombError as exc:
        raise ImageTooLargeError(f"image exceeds {max_pixels} pixels") from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, EOFError) as exc:
        raise ImageUnreadableError(type(exc).__name__) from exc
    return img


def recognise(img: Image.Image, *, deadline: float, languages: str = "eng") -> str:
    """Run tesseract on one image; raises `TimeoutError` past the deadline."""
    import pytesseract

    if not tesseract_available():
        raise OcrUnavailableError("tesseract binary not found")
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    try:
        text = pytesseract.image_to_string(
            img, lang=languages, timeout=max(_remaining(deadline), _MIN_CALL_SECONDS)
        )
    except pytesseract.TesseractNotFoundError as exc:
        raise OcrUnavailableError("tesseract binary not found") from exc
    except RuntimeError as exc:  # pytesseract signals its subprocess timeout this way
        if "timeout" in str(exc).lower():
            raise TimeoutError("tesseract timed out") from exc
        raise
    return str(text).strip()


def ocr_image_text(data: bytes, *, max_pixels: int, deadline: float, languages: str = "eng") -> str:
    """Text found in an image file (blocking)."""
    _remaining(deadline)
    img = _open_image(data, max_pixels)
    return recognise(img, deadline=deadline, languages=languages)


def render_page(
    data: bytes, page: int, *, max_side_px: int, deadline: float, max_pixels: int
) -> Image.Image | None:
    """One 1-based PDF page as an image, longest side scaled to `max_side_px`
    (so a huge MediaBox cannot blow up memory). None if poppler cannot render it."""
    from pdf2image import convert_from_bytes
    from pdf2image.exceptions import (
        PDFInfoNotInstalledError,
        PDFPageCountError,
        PDFPopplerTimeoutError,
        PDFSyntaxError,
    )

    try:
        images = convert_from_bytes(
            data,
            first_page=page,
            last_page=page,
            size=max_side_px,
            fmt="png",
            timeout=max(int(_remaining(deadline)) + 1, 1),
        )
    except PDFPopplerTimeoutError as exc:
        raise TimeoutError("poppler timed out") from exc
    except PDFInfoNotInstalledError as exc:
        raise OcrUnavailableError("poppler is not installed") from exc
    except (PDFPageCountError, PDFSyntaxError, OSError):
        return None
    if not images:
        return None
    img: Image.Image = images[0]
    if img.width * img.height > max_pixels:
        return None
    return img


def _ocr_page_text(data: bytes, page: int, *, settings: Any, deadline: float) -> str:
    img = render_page(
        data,
        page,
        max_side_px=settings.ocr_render_max_side_px,
        deadline=deadline,
        max_pixels=settings.max_image_pixels,
    )
    if img is None:
        return ""
    return recognise(img, deadline=deadline, languages=settings.ocr_languages)


async def ocr_pages(
    ctx: ToolContext, doc: Document, data: bytes, page_numbers: list[int]
) -> list[ChunkIn]:
    """Chunks (locator `{"page_number": n}`) for the given 1-based PDF pages.

    Only the listed pages are rendered, and never beyond the page cap. Each page
    runs in a worker thread, so the worker's extraction timeout can cancel the
    await between and during pages; the subprocesses carry the same deadline.
    Missing OCR binaries leave the pages un-OCR'd (the caller reports it).
    """
    settings = ctx.settings
    pages = [p for p in page_numbers if 1 <= p <= settings.max_pdf_pages]
    if not pages:
        return []
    if not tesseract_available():
        logger.warning("ocr skipped: tesseract not installed", extra={"doc_id": str(doc.id)})
        return []
    deadline = time.monotonic() + settings.extraction_timeout_seconds
    chunks: list[ChunkIn] = []
    for page in pages:
        try:
            text = await asyncio.to_thread(
                _ocr_page_text, data, page, settings=settings, deadline=deadline
            )
        except OcrUnavailableError:
            logger.warning("ocr skipped: poppler not installed", extra={"doc_id": str(doc.id)})
            return []
        except OcrError:
            continue
        chunks.extend(
            chunk(
                text,
                provenance={"page_number": page},
                max_tokens=settings.chunk_max_words,
                overlap=settings.chunk_overlap_words,
            )
        )
    return chunks
