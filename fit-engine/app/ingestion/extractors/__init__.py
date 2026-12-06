"""Extractors register themselves with `app.ingestion.registry.register` on import.

The worker imports this package at startup, which loads every built-in extractor.
"""

from app.ingestion.extractors import media, text_doc

__all__ = ["media", "text_doc"]
