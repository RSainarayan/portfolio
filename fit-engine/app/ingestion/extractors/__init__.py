"""Extractors register themselves with `app.ingestion.registry.register` on import.

The worker imports this package at startup, which loads every built-in extractor.
"""

from app.ingestion.extractors import text_doc

__all__ = ["text_doc"]
