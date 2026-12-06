"""Object storage protocol and key rules.

Keys are always ``<tenant_id>/<doc_id>/<sha256>``: the user's filename never
becomes part of a path or object name.
"""

from __future__ import annotations

import re
import uuid
from typing import Protocol

_SHA256_HEX = re.compile(r"^[0-9a-f]{64}$")
_SEGMENT = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9_.-]*$")


class ObjectNotFoundError(KeyError):
    """The key does not exist in storage."""


class InvalidKeyError(ValueError):
    """The key is not a safe relative object key."""


class ObjectStorage(Protocol):
    async def put(self, key: str, data: bytes, content_type: str | None) -> None: ...

    async def get(self, key: str) -> bytes: ...

    async def delete(self, key: str) -> None:
        """Remove the object; deleting a missing key is not an error."""
        ...


def object_key(tenant_id: uuid.UUID, doc_id: uuid.UUID, sha256_hex: str) -> str:
    if not _SHA256_HEX.match(sha256_hex):
        raise ValueError("sha256_hex must be 64 lowercase hex characters")
    return f"{tenant_id}/{doc_id}/{sha256_hex}"


def validate_key(key: str) -> list[str]:
    """Split a key into segments, rejecting anything that could escape a root."""
    if not key or len(key) > 1024:
        raise InvalidKeyError("empty or overlong key")
    segments = key.split("/")
    for seg in segments:
        if not _SEGMENT.match(seg) or seg in {".", ".."} or ".." in seg:
            raise InvalidKeyError("unsafe key segment")
    return segments
