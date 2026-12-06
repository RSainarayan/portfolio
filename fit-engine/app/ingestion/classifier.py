"""Decide what a file is: magic bytes first, then the declared MIME, then the
extension. Names and declared types are client-supplied and only refine text
files; binary formats are decided by their bytes.
"""

from __future__ import annotations

import codecs
import csv
import io
import zipfile
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Literal

import filetype

Modality = Literal["text", "pdf", "docx", "tabular", "image", "audio", "video", "unknown"]

OCTET_STREAM = "application/octet-stream"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
XLS_MIME = "application/vnd.ms-excel"
PARQUET_MIME = "application/vnd.apache.parquet"
CSV_MIME = "text/csv"
TSV_MIME = "text/tab-separated-values"

_OLE_MAGIC = bytes.fromhex("d0cf11e0a1b11ae1")
_TEXT_SAMPLE = 64 * 1024

# Text MIME types that say something specific (text/plain does not).
_TEXT_MIMES_TABULAR = {CSV_MIME: CSV_MIME, "application/csv": CSV_MIME, TSV_MIME: TSV_MIME}
_TEXT_MIMES_SPECIFIC = {
    "text/markdown",
    "text/x-markdown",
    "text/html",
    "application/xhtml+xml",
    "application/json",
    "application/xml",
    "text/xml",
}

_EXT_TABULAR_TEXT = {"csv": CSV_MIME, "tsv": TSV_MIME, "tab": TSV_MIME}
_EXT_TEXT = {
    "txt": "text/plain",
    "text": "text/plain",
    "log": "text/plain",
    "md": "text/markdown",
    "markdown": "text/markdown",
    "rst": "text/x-rst",
    "html": "text/html",
    "htm": "text/html",
    "xhtml": "application/xhtml+xml",
    "xml": "application/xml",
    "json": "application/json",
    "jsonl": "application/x-ndjson",
    "yaml": "application/yaml",
    "yml": "application/yaml",
    "toml": "application/toml",
    "ini": "text/plain",
    "sql": "application/sql",
    "py": "text/x-python",
    "js": "text/javascript",
    "mjs": "text/javascript",
    "ts": "text/x-typescript",
    "tsx": "text/x-typescript",
    "jsx": "text/javascript",
    "java": "text/x-java",
    "kt": "text/x-kotlin",
    "go": "text/x-go",
    "rs": "text/x-rust",
    "rb": "text/x-ruby",
    "php": "text/x-php",
    "c": "text/x-c",
    "h": "text/x-c",
    "cpp": "text/x-c++",
    "hpp": "text/x-c++",
    "cs": "text/x-csharp",
    "swift": "text/x-swift",
    "sh": "text/x-shellscript",
    "css": "text/css",
}


@dataclass(frozen=True, slots=True)
class Classification:
    modality: Modality
    mime: str
    ext: str


def extension(filename: str) -> str:
    suffix = PurePosixPath(filename.replace("\\", "/")).suffix
    return suffix[1:].lower() if suffix else ""


def classify(data: bytes, filename: str, declared_mime: str | None) -> Classification:
    ext = extension(filename)
    declared = (declared_mime or "").split(";", 1)[0].strip().lower()

    binary = _classify_binary(data, ext, declared)
    if binary is not None:
        return Classification(binary[0], binary[1], ext)
    if not _looks_like_text(data):
        return Classification("unknown", OCTET_STREAM, ext)
    modality, mime = _classify_text(data, ext, declared)
    return Classification(modality, mime, ext)


# --- magic bytes --------------------------------------------------------------------


def _classify_binary(data: bytes, ext: str, declared: str) -> tuple[Modality, str] | None:
    head = data[:1024]
    if head.lstrip(b"\x00\t\n\r ")[:5] == b"%PDF-":
        return "pdf", "application/pdf"
    if head.startswith(b"PK\x03\x04"):
        return _classify_zip(data)
    if head.startswith(b"PAR1"):
        return "tabular", PARQUET_MIME
    if head.startswith(_OLE_MAGIC):
        # Legacy Office container: only .xls is supported (as a spreadsheet).
        if ext == "xls" or declared == XLS_MIME:
            return "tabular", XLS_MIME
        return "unknown", "application/x-ole-storage"

    kind = filetype.guess(head)
    if kind is None:
        return None
    mime = str(kind.mime)
    top = mime.split("/", 1)[0]
    if top == "image":
        return "image", mime
    if top == "audio":
        return "audio", mime
    if top == "video":
        return "video", mime
    return "unknown", mime


def _classify_zip(data: bytes) -> tuple[Modality, str]:
    try:
        # Reads only the central directory; nothing is decompressed here.
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            names = set(zf.namelist())
    except (zipfile.BadZipFile, ValueError, OSError):
        return "unknown", "application/zip"
    if "word/document.xml" in names:
        return "docx", DOCX_MIME
    if "xl/workbook.xml" in names:
        return "tabular", XLSX_MIME
    if "ppt/presentation.xml" in names:
        return "unknown", PPTX_MIME
    return "unknown", "application/zip"


# --- text ---------------------------------------------------------------------------------


def _looks_like_text(data: bytes) -> bool:
    if not data:
        return False
    sample = data[:_TEXT_SAMPLE]
    if b"\x00" in sample:
        return False
    try:
        # final=False tolerates a multi-byte character cut by the sample boundary.
        text = codecs.getincrementaldecoder("utf-8-sig")().decode(sample, final=False)
    except UnicodeDecodeError:
        return False
    if not text:
        return False
    control = sum(1 for ch in text if ord(ch) < 32 and ch not in "\t\n\r\f\v\b")
    return control / len(text) < 0.01


def _classify_text(data: bytes, ext: str, declared: str) -> tuple[Modality, str]:
    if declared in _TEXT_MIMES_TABULAR:
        return "tabular", _TEXT_MIMES_TABULAR[declared]
    if declared in _TEXT_MIMES_SPECIFIC:
        return "text", declared
    if ext in _EXT_TABULAR_TEXT:
        return "tabular", _EXT_TABULAR_TEXT[ext]
    if ext in _EXT_TEXT:
        return "text", _EXT_TEXT[ext]
    delimiter = _sniff_delimiter(data)
    if delimiter == ",":
        return "tabular", CSV_MIME
    if delimiter == "\t":
        return "tabular", TSV_MIME
    return "text", "text/plain"


def _sniff_delimiter(data: bytes) -> str | None:
    """Comma/tab separated if at least 3 lines all split into the same number
    (>= 2) of fields. Prose rarely passes this."""
    text = data[:_TEXT_SAMPLE].decode("utf-8", errors="ignore")
    lines = [ln for ln in text.splitlines()[:20] if ln.strip()]
    if len(lines) < 3:
        return None
    for delimiter in (",", "\t"):
        try:
            counts = {len(row) for row in csv.reader(lines, delimiter=delimiter)}
        except csv.Error:
            continue
        if len(counts) == 1 and counts.pop() >= 2:
            return delimiter
    return None
