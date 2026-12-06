"""S3-compatible storage (AWS S3 or MinIO) via boto3, run off the event loop."""

from __future__ import annotations

import asyncio
from typing import Any, Protocol

import boto3
from botocore.exceptions import ClientError

from app.storage.base import ObjectNotFoundError, validate_key

_MISSING_CODES = {"NoSuchKey", "404", "NotFound"}


class S3Client(Protocol):
    def put_object(self, **kwargs: Any) -> Any: ...

    def get_object(self, **kwargs: Any) -> Any: ...

    def delete_object(self, **kwargs: Any) -> Any: ...


class S3Storage:
    def __init__(
        self,
        bucket: str,
        endpoint_url: str | None = None,
        *,
        region_name: str | None = None,
        client: S3Client | None = None,
    ) -> None:
        self.bucket = bucket
        self._client: S3Client = (
            client
            if client is not None
            else boto3.client("s3", endpoint_url=endpoint_url, region_name=region_name)
        )

    async def put(self, key: str, data: bytes, content_type: str | None) -> None:
        validate_key(key)
        # Stored as opaque bytes: the declared type is untrusted and objects are
        # never served straight from the bucket.
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType="application/octet-stream",
        )

    async def get(self, key: str) -> bytes:
        validate_key(key)
        return await asyncio.to_thread(self._get, key)

    def _get(self, key: str) -> bytes:
        try:
            response = self._client.get_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _MISSING_CODES:
                raise ObjectNotFoundError(key) from None
            raise
        body: bytes = response["Body"].read()
        return body

    async def delete(self, key: str) -> None:
        validate_key(key)
        await asyncio.to_thread(self._client.delete_object, Bucket=self.bucket, Key=key)
