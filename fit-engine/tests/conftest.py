"""Shared fixtures: each test session gets its own throwaway Postgres database.

`TEST_DATABASE_URL` must point at an admin connection on a Postgres 16 server
with pgvector available; databases named ``fit_test_<hex>`` are created and
dropped there.
"""

from __future__ import annotations

import asyncio
import os
import secrets
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import asyncpg
import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from pydantic import SecretStr
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.main import create_app

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ADMIN_URL = "postgresql+asyncpg://postgres@localhost:5433/postgres"


def admin_url() -> str:
    return os.environ.get("TEST_DATABASE_URL", DEFAULT_ADMIN_URL)


def _asyncpg_dsn(url: str) -> str:
    return make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)


async def _create_database(name: str) -> None:
    conn = await asyncpg.connect(_asyncpg_dsn(admin_url()))
    try:
        await conn.execute(f'CREATE DATABASE "{name}"')
    finally:
        await conn.close()


async def _drop_database(name: str) -> None:
    conn = await asyncpg.connect(_asyncpg_dsn(admin_url()))
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    finally:
        await conn.close()


def create_test_database() -> str:
    """Create an empty database and return its SQLAlchemy URL."""
    name = f"fit_test_{secrets.token_hex(6)}"
    asyncio.run(_create_database(name))
    return make_url(admin_url()).set(database=name).render_as_string(hide_password=False)


def drop_test_database(url: str) -> None:
    name = make_url(url).database
    assert name is not None and name.startswith("fit_test_")
    asyncio.run(_drop_database(name))


def alembic_config(database_url: str) -> Config:
    cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    cfg.attributes["database_url"] = database_url
    return cfg


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    """A migrated database shared by the session."""
    url = create_test_database()
    try:
        command.upgrade(alembic_config(url), "head")
        yield url
    finally:
        drop_test_database(url)


@pytest.fixture
def empty_database_url() -> Iterator[str]:
    """A fresh, unmigrated database for migration tests."""
    url = create_test_database()
    try:
        yield url
    finally:
        drop_test_database(url)


@pytest.fixture
def demo_key() -> str:
    return secrets.token_urlsafe(32)


@pytest.fixture
def settings(database_url: str, demo_key: str, tmp_path: Path) -> Settings:
    return Settings(
        _env_file=None,  # type: ignore[call-arg]
        database_url=database_url,
        demo_api_key=SecretStr(demo_key),
        storage_backend="local",
        storage_root=str(tmp_path / "storage"),
        embedder="fake",
        load_default_cv_on_startup=False,
    )


@pytest.fixture
async def app(settings: Settings) -> AsyncIterator[FastAPI]:
    application = create_app(settings)
    async with application.router.lifespan_context(application):
        yield application


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
