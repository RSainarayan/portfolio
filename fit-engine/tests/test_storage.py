"""Task 3: object storage (local filesystem and S3-compatible)."""

from __future__ import annotations

import threading
import uuid
from pathlib import Path
from typing import Any

import pytest
from botocore.exceptions import ClientError
from pydantic import SecretStr

from app.core.config import ConfigError, Settings, validate_for_startup
from app.storage import build_storage
from app.storage.base import InvalidKeyError, ObjectNotFoundError, object_key
from app.storage.local import LocalStorage
from app.storage.s3 import S3Storage

SHA = "a" * 64


def test_object_key_is_tenant_doc_hash_only() -> None:
    tenant, doc = uuid.uuid4(), uuid.uuid4()
    assert object_key(tenant, doc, SHA) == f"{tenant}/{doc}/{SHA}"
    with pytest.raises(ValueError):
        object_key(tenant, doc, "not-a-hash")


# --- local ----------------------------------------------------------------------


async def test_local_roundtrip_and_delete(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path / "root")
    key = object_key(uuid.uuid4(), uuid.uuid4(), SHA)
    await storage.put(key, b"hello", "text/plain")
    assert await storage.get(key) == b"hello"
    assert (tmp_path / "root" / key).read_bytes() == b"hello"

    await storage.put(key, b"replaced", None)
    assert await storage.get(key) == b"replaced"
    # Atomic writes leave no temporary files behind.
    assert [p.name for p in (tmp_path / "root" / key).parent.iterdir()] == [SHA]

    await storage.delete(key)
    with pytest.raises(ObjectNotFoundError):
        await storage.get(key)
    await storage.delete(key)  # idempotent
    # Empty per-document/per-tenant directories are cleaned up.
    assert list((tmp_path / "root").iterdir()) == []


async def test_local_missing_object(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    with pytest.raises(ObjectNotFoundError):
        await storage.get(object_key(uuid.uuid4(), uuid.uuid4(), SHA))


@pytest.mark.parametrize(
    "key", ["../escape", "/etc/passwd", "a/../../b", "a//b", "", "a/./b", "a\\b", "a/b\x00"]
)
async def test_local_rejects_unsafe_keys(tmp_path: Path, key: str) -> None:
    storage = LocalStorage(tmp_path / "root")
    with pytest.raises(InvalidKeyError):
        await storage.put(key, b"x", None)
    with pytest.raises(InvalidKeyError):
        await storage.get(key)
    assert not (tmp_path / "escape").exists()


# --- s3 ---------------------------------------------------------------------------


class FakeBody:
    def __init__(self, data: bytes) -> None:
        self._data = data

    def read(self) -> bytes:
        return self._data


class FakeS3Client:
    """Just enough of a boto3 S3 client; records calls and their threads."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.threads: set[int] = set()

    def put_object(self, **kw: Any) -> dict[str, Any]:
        self.calls.append(("put_object", kw))
        self.threads.add(threading.get_ident())
        self.objects[(kw["Bucket"], kw["Key"])] = kw["Body"]
        return {}

    def get_object(self, **kw: Any) -> dict[str, Any]:
        self.calls.append(("get_object", kw))
        self.threads.add(threading.get_ident())
        try:
            return {"Body": FakeBody(self.objects[(kw["Bucket"], kw["Key"])])}
        except KeyError:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "missing"}}, "GetObject"
            ) from None

    def delete_object(self, **kw: Any) -> dict[str, Any]:
        self.calls.append(("delete_object", kw))
        self.threads.add(threading.get_ident())
        self.objects.pop((kw["Bucket"], kw["Key"]), None)
        return {}


async def test_s3_roundtrip_with_fake_client() -> None:
    fake = FakeS3Client()
    storage = S3Storage("bucket-1", None, client=fake)
    key = object_key(uuid.uuid4(), uuid.uuid4(), SHA)

    await storage.put(key, b"data", "application/pdf")
    assert fake.calls[0] == (
        "put_object",
        {
            "Bucket": "bucket-1",
            "Key": key,
            "Body": b"data",
            "ContentType": "application/octet-stream",
        },
    )
    assert await storage.get(key) == b"data"
    await storage.delete(key)
    assert fake.calls[-1] == ("delete_object", {"Bucket": "bucket-1", "Key": key})
    with pytest.raises(ObjectNotFoundError):
        await storage.get(key)
    # boto3 is synchronous: calls run off the event loop thread.
    assert threading.get_ident() not in fake.threads


async def test_s3_other_errors_propagate() -> None:
    class Broken(FakeS3Client):
        def get_object(self, **kw: Any) -> dict[str, Any]:
            raise ClientError({"Error": {"Code": "AccessDenied", "Message": "no"}}, "GetObject")

    storage = S3Storage("b", None, client=Broken())
    with pytest.raises(ClientError):
        await storage.get(object_key(uuid.uuid4(), uuid.uuid4(), SHA))


async def test_s3_rejects_unsafe_keys() -> None:
    storage = S3Storage("b", None, client=FakeS3Client())
    with pytest.raises(InvalidKeyError):
        await storage.put("../x", b"", None)


# --- factory and config -----------------------------------------------------------


def _settings(**kw: Any) -> Settings:
    return Settings(_env_file=None, demo_api_key=SecretStr("x" * 32), **kw)  # type: ignore[call-arg]


def test_build_storage_local(tmp_path: Path) -> None:
    storage = build_storage(_settings(storage_backend="local", storage_root=str(tmp_path)))
    assert isinstance(storage, LocalStorage)


def test_build_storage_s3() -> None:
    storage = build_storage(
        _settings(
            storage_backend="s3",
            s3_bucket="fit",
            s3_endpoint_url="http://minio:9000",
            s3_region="us-east-1",
        )
    )
    assert isinstance(storage, S3Storage)
    assert storage.bucket == "fit"


def test_s3_backend_requires_bucket() -> None:
    with pytest.raises(ConfigError):
        validate_for_startup(_settings(storage_backend="s3"))
