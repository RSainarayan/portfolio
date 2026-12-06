"""Split extracted text into search chunks.

Extractors split on structural boundaries first (page, section, sheet) and call
`chunk` once per segment with that segment's provenance, so a chunk never spans
two pages or sections. Inside a segment, paragraphs (blank-line separated) are
packed greedily; a paragraph longer than the window is cut into word windows.
Consecutive chunks of a segment share `overlap` tokens.

"Tokens" are whitespace-separated words: cheap, deterministic and close enough
for sizing (the embedding model truncates its own input).
"""

from __future__ import annotations

import re
from typing import Any

from app.ingestion.types import ChunkIn

# bge-small-en-v1.5 reads 512 model tokens; ~350 English words stay inside that.
DEFAULT_MAX_TOKENS = 350
DEFAULT_OVERLAP = 50

_PARAGRAPH_BREAK = re.compile(r"\n\s*\n")


def _paragraphs(text: str) -> list[list[str]]:
    out = []
    for para in _PARAGRAPH_BREAK.split(text):
        words = para.split()
        if words:
            out.append(words)
    return out


def chunk(
    text: str,
    *,
    provenance: dict[str, Any],
    max_tokens: int = DEFAULT_MAX_TOKENS,
    overlap: int = DEFAULT_OVERLAP,
) -> list[ChunkIn]:
    """Chunks of at most `max_tokens` words, each carrying a copy of `provenance`."""
    if max_tokens <= 0 or overlap < 0 or overlap >= max_tokens:
        raise ValueError("need max_tokens > 0 and 0 <= overlap < max_tokens")
    paragraphs = _paragraphs(text)
    if not paragraphs:
        return []

    # Units no longer than the window; long paragraphs become word windows.
    step = max_tokens - overlap
    # (words, continues): `continues` marks a window that already starts with
    # the previous window's last `overlap` words.
    units: list[tuple[list[str], bool]] = []
    for words in paragraphs:
        if len(words) <= max_tokens:
            units.append((words, False))
            continue
        start = 0
        while True:
            units.append((words[start : start + max_tokens], start > 0))
            if start + max_tokens >= len(words):
                break
            start += step

    chunks: list[list[list[str]]] = []  # each chunk: list of paragraphs (word lists)
    current: list[list[str]] = []
    size = 0
    for unit, continues in units:
        if current and size + len(unit) > max_tokens:
            chunks.append(current)
            tail = [w for para in current for w in para][-overlap:] if overlap else []
            if continues or len(tail) + len(unit) > max_tokens:
                tail = []
            current = [tail] if tail else []
            size = len(tail)
        current.append(unit)
        size += len(unit)
    if current:
        chunks.append(current)

    return [
        ChunkIn(
            text="\n\n".join(" ".join(p) for p in paras),
            locator=dict(provenance),
        )
        for paras in chunks
    ]


def chunk_segments(
    segments: list[tuple[str, dict[str, Any]]],
    *,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    overlap: int = DEFAULT_OVERLAP,
) -> list[ChunkIn]:
    """`chunk` over (text, provenance) segments, in order."""
    out: list[ChunkIn] = []
    for text, provenance in segments:
        out.extend(chunk(text, provenance=provenance, max_tokens=max_tokens, overlap=overlap))
    return out
