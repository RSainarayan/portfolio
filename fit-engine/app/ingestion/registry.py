"""Extractor registry: modality -> extractor, with a fallback for the rest.

Later tasks add extractors with ``register(MyExtractor())`` at import time of
``app.ingestion.extractors``; the worker routes each file with ``route``.
"""

from __future__ import annotations

from app.ingestion.classifier import Classification
from app.ingestion.types import ChunkIn, Extractor, ExtractResult, TableIn

__all__ = [
    "ChunkIn",
    "ExtractResult",
    "Extractor",
    "ExtractorRegistry",
    "TableIn",
    "default_registry",
    "register",
    "route",
]


class ExtractorRegistry:
    def __init__(self, fallback: Extractor | None = None) -> None:
        self._by_modality: dict[str, Extractor] = {}
        self._fallback = fallback

    @property
    def fallback(self) -> Extractor:
        # Imported lazily: extractor modules import this one to register.
        if self._fallback is None:
            from app.ingestion.extractors.fallback import FallbackExtractor

            self._fallback = FallbackExtractor()
        return self._fallback

    def register(self, extractor: Extractor) -> Extractor:
        """Handle every modality the extractor declares (last registration wins)."""
        for modality in extractor.modalities:
            self._by_modality[modality] = extractor
        return extractor

    def route(self, classification: Classification) -> Extractor:
        return self._by_modality.get(classification.modality, self.fallback)


default_registry = ExtractorRegistry()


def register(extractor: Extractor) -> Extractor:
    return default_registry.register(extractor)


def route(classification: Classification) -> Extractor:
    return default_registry.route(classification)
