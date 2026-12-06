"""Text embeddings: bge-small (384 dims) via fastembed, or a deterministic fake.

`Embedder.embed` is synchronous and CPU-bound; async callers go through
`embed_texts`, which runs it in a worker thread so timeouts can fire.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import re
import threading
from typing import TYPE_CHECKING, Any, Protocol

from app.db.models import EMBEDDING_DIMENSIONS

if TYPE_CHECKING:
    from app.core.config import Settings

logger = logging.getLogger("app.search.embeddings")

DEFAULT_MODEL = "BAAI/bge-small-en-v1.5"
_TOKEN = re.compile(r"\w+", re.UNICODE)


class Embedder(Protocol):
    dimensions: int

    def embed(self, texts: list[str]) -> list[list[float]]:
        """One vector of `dimensions` floats per text, in order."""
        ...


class FakeEmbedder:
    """Deterministic hashed bag-of-words vectors (unit length).

    Texts sharing words get similar vectors, so retrieval tests behave
    sensibly without a model download. Test/dev only.
    """

    def __init__(self, dimensions: int = EMBEDDING_DIMENSIONS) -> None:
        self.dimensions = dimensions

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    def _one(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        tokens = _TOKEN.findall(text.lower()) or [""]
        for token in tokens:
            digest = hashlib.sha256(token.encode()).digest()
            index = int.from_bytes(digest[:4], "big") % self.dimensions
            vec[index] += 1.0 if digest[4] & 1 else -1.0
        norm = math.sqrt(sum(x * x for x in vec))
        if norm == 0:
            vec[0], norm = 1.0, 1.0
        return [x / norm for x in vec]


class FastEmbedder:
    """fastembed ONNX model, loaded on first use (never at import or startup).

    The first call downloads the model into `cache_dir` if it is not there yet.
    """

    def __init__(
        self,
        model_name: str = DEFAULT_MODEL,
        *,
        cache_dir: str | None = None,
        batch_size: int = 32,
        dimensions: int = EMBEDDING_DIMENSIONS,
    ) -> None:
        self.model_name = model_name
        self.cache_dir = cache_dir
        self.batch_size = batch_size
        self.dimensions = dimensions
        self._model: Any = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def _get_model(self) -> Any:
        with self._lock:
            if self._model is None:
                from fastembed import TextEmbedding

                logger.info("loading embedding model")
                self._model = TextEmbedding(model_name=self.model_name, cache_dir=self.cache_dir)
            return self._model

    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_model()
        vectors = [v.tolist() for v in model.embed(texts, batch_size=self.batch_size)]
        if any(len(v) != self.dimensions for v in vectors):
            raise ValueError("embedding model returned an unexpected dimension")
        return vectors


def build_embedder(settings: Settings) -> Embedder:
    if settings.embedder == "fake":
        return FakeEmbedder(settings.embedding_dimensions)
    return FastEmbedder(
        settings.embedding_model,
        cache_dir=settings.embedding_cache_dir,
        batch_size=settings.embedding_batch_size,
        dimensions=settings.embedding_dimensions,
    )


async def embed_texts(embedder: Embedder, texts: list[str]) -> list[list[float]]:
    """Embed off the event loop."""
    if not texts:
        return []
    return await asyncio.to_thread(embedder.embed, texts)
