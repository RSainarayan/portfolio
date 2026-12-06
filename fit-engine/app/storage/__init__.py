"""Object storage: local filesystem or S3-compatible."""

from __future__ import annotations

from app.core.config import Settings
from app.storage.base import ObjectStorage


def build_storage(settings: Settings) -> ObjectStorage:
    if settings.storage_backend == "s3":
        from app.storage.s3 import S3Storage

        if not settings.s3_bucket:
            raise ValueError("S3_BUCKET is required for the s3 storage backend")
        return S3Storage(
            settings.s3_bucket, settings.s3_endpoint_url, region_name=settings.s3_region
        )
    from app.storage.local import LocalStorage

    return LocalStorage(settings.storage_root)
