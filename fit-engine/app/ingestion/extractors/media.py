"""Images (OCR) and audio/video (optional transcripts).

Images: OCR text becomes chunks with `{"page_number": 1}`; no text, a too-large
or unreadable image, or a missing `tesseract` end as METADATA_ONLY with a short
reason. Audio and video are transcribed only when `TRANSCRIPTS_ENABLED=true`
and the optional `transcripts` extra (faster-whisper) is installed; otherwise
the file is METADATA_ONLY with "Transcription is not enabled".

OCR and transcription are blocking, so they run in `asyncio.to_thread` and the
worker's extraction timeout can fire. Transcribers get a `threading.Event` that
is set when the await is cancelled, so a timed-out transcription stops between
segments. Neither text nor transcripts ever reach a log line or a status detail.
"""

from __future__ import annotations

import asyncio
import importlib.util
import io
import threading
import time
from dataclasses import dataclass
from functools import partial
from typing import TYPE_CHECKING, Any, Protocol

from app.db.models import DocumentStatus
from app.ingestion import ocr
from app.ingestion.chunking import chunk
from app.ingestion.registry import register
from app.ingestion.types import ChunkIn, ExtractResult

if TYPE_CHECKING:
    from app.core.config import Settings
    from app.core.context import ToolContext
    from app.db.models import Document

NOT_ENABLED = "Transcription is not enabled"


@dataclass(frozen=True, slots=True)
class TranscriptSegment:
    start: float  # seconds
    end: float
    text: str


class Transcriber(Protocol):
    """Blocking speech-to-text. Called in a worker thread; should check
    `cancel` between segments and stop early when it is set."""

    def transcribe(
        self, data: bytes, ext: str, cancel: threading.Event
    ) -> list[TranscriptSegment]: ...


def format_timestamp(seconds: float) -> str:
    """ "mm:ss" (minutes keep counting past 59)."""
    total = max(int(seconds), 0)
    return f"{total // 60:02d}:{total % 60:02d}"


def faster_whisper_available() -> bool:
    return importlib.util.find_spec("faster_whisper") is not None


class FasterWhisperTranscriber:
    """faster-whisper (CTranslate2) on CPU, int8. The model loads on first use
    and is downloaded into `cache_dir`. Requires the `transcripts` extra."""

    def __init__(self, model_name: str, *, cache_dir: str) -> None:
        self._model_name = model_name
        self._cache_dir = cache_dir
        self._model: Any = None
        self._lock = threading.Lock()

    def _load(self) -> Any:
        with self._lock:
            if self._model is None:
                from faster_whisper import WhisperModel

                self._model = WhisperModel(
                    self._model_name,
                    device="cpu",
                    compute_type="int8",
                    download_root=self._cache_dir,
                )
            return self._model

    def transcribe(self, data: bytes, ext: str, cancel: threading.Event) -> list[TranscriptSegment]:
        model = self._load()
        segments, _info = model.transcribe(io.BytesIO(data), vad_filter=True)
        out: list[TranscriptSegment] = []
        for seg in segments:  # lazy generator: cancel takes effect between segments
            if cancel.is_set():
                raise TimeoutError("transcription cancelled")
            out.append(TranscriptSegment(float(seg.start), float(seg.end), str(seg.text).strip()))
        return out


def build_transcriber(settings: Settings) -> Transcriber | None:
    """The real transcriber, or None when disabled or the extra is missing."""
    if not settings.transcripts_enabled or not faster_whisper_available():
        return None
    return FasterWhisperTranscriber(
        settings.transcription_model, cache_dir=settings.transcription_cache_dir
    )


def transcript_chunks(
    segments: list[TranscriptSegment], *, max_words: int, overlap: int
) -> list[ChunkIn]:
    """Pack consecutive segments into chunks of at most `max_words`, each
    located by the start time of its first segment. A single segment longer
    than the window is cut into overlapping word windows with the same time."""
    chunks: list[ChunkIn] = []
    buffer: list[str] = []
    words = 0
    start = 0.0

    def flush() -> None:
        if buffer:
            chunks.append(
                ChunkIn(text=" ".join(buffer), locator={"timestamp": format_timestamp(start)})
            )
        buffer.clear()

    for seg in segments:
        text = seg.text.strip()
        n = len(text.split())
        if n == 0:
            continue
        if n > max_words:
            flush()
            words = 0
            chunks.extend(
                chunk(
                    text,
                    provenance={"timestamp": format_timestamp(seg.start)},
                    max_tokens=max_words,
                    overlap=overlap,
                )
            )
            continue
        if buffer and words + n > max_words:
            flush()
            words = 0
        if not buffer:
            start = seg.start
        buffer.append(text)
        words += n
    flush()
    return chunks


class MediaExtractor:
    modalities = frozenset({"image", "audio", "video"})

    def __init__(self, transcriber: Transcriber | None = None) -> None:
        self._transcriber = transcriber
        self._built: Transcriber | None = None

    async def extract(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        if doc.modality == "image":
            return await self._image(ctx, data)
        return await self._av(ctx, doc, data)

    # --- images ------------------------------------------------------------------

    async def _image(self, ctx: ToolContext, data: bytes) -> ExtractResult:
        s = ctx.settings
        deadline = time.monotonic() + s.extraction_timeout_seconds
        try:
            text = await asyncio.to_thread(
                partial(
                    ocr.ocr_image_text,
                    data,
                    max_pixels=s.max_image_pixels,
                    deadline=deadline,
                    languages=s.ocr_languages,
                )
            )
        except ocr.ImageTooLargeError:
            return _metadata_only(f"Image exceeds the {s.max_image_pixels} pixel limit")
        except ocr.ImageUnreadableError:
            return _metadata_only("Image could not be read")
        except ocr.OcrUnavailableError:
            return _metadata_only("OCR is not available")
        except ocr.OcrFailedError:
            return _metadata_only("Image could not be read")
        chunks = chunk(
            text,
            provenance={"page_number": 1},
            max_tokens=s.chunk_max_words,
            overlap=s.chunk_overlap_words,
        )
        if not chunks:
            return _metadata_only("No text found in image")
        return ExtractResult(status=DocumentStatus.INDEXED, chunks=chunks)

    # --- audio / video ---------------------------------------------------------------

    def _resolve(self, settings: Settings) -> Transcriber | None:
        if not settings.transcripts_enabled:
            return None
        if self._transcriber is not None:
            return self._transcriber
        if self._built is None:
            self._built = build_transcriber(settings)
        return self._built

    async def _av(self, ctx: ToolContext, doc: Document, data: bytes) -> ExtractResult:
        s = ctx.settings
        transcriber = self._resolve(s)
        if transcriber is None:
            return _metadata_only(NOT_ENABLED)
        ext = str((doc.doc_metadata or {}).get("ext") or "")
        cancel = threading.Event()
        try:
            segments = await asyncio.to_thread(transcriber.transcribe, data, ext, cancel)
        finally:
            cancel.set()  # also fires on timeout/cancellation: the thread stops early
        chunks = await asyncio.to_thread(
            partial(
                transcript_chunks,
                segments,
                max_words=s.chunk_max_words,
                overlap=s.chunk_overlap_words,
            )
        )
        if not chunks:
            return _metadata_only("No speech found in media")
        return ExtractResult(
            status=DocumentStatus.INDEXED,
            chunks=chunks,
            metadata={"transcript_segments": len(segments)},
        )


def _metadata_only(detail: str) -> ExtractResult:
    return ExtractResult(status=DocumentStatus.METADATA_ONLY, detail=detail)


register(MediaExtractor())
