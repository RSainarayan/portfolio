"""Bearer API-key authentication. Only the SHA-256 hex of a key is stored."""

from __future__ import annotations

import hashlib
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.context import ToolContext
from app.core.logging import bind_tenant
from app.db.models import Tenant
from app.db.session import get_db

_bearer = HTTPBearer(auto_error=False)


def hash_api_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing API key",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def tenant_for_key(db: AsyncSession, key: str) -> Tenant | None:
    """Resolve a raw bearer key to its tenant (shared by REST and MCP)."""
    if not key:
        return None
    result = await db.execute(select(Tenant).where(Tenant.key_sha256 == hash_api_key(key)))
    return result.scalar_one_or_none()


async def current_tenant(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Tenant:
    """FastAPI dependency: 401 unless the bearer key belongs to a tenant."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    tenant = await tenant_for_key(db, credentials.credentials)
    if tenant is None:
        raise _unauthorized()
    request.state.tenant_id = tenant.id
    bind_tenant(str(tenant.id))
    return tenant


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


async def tool_context(
    request: Request,
    tenant: Annotated[Tenant, Depends(current_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ToolContext:
    """FastAPI dependency building the server-side ToolContext for a request."""
    return ToolContext(
        tenant_id=tenant.id,
        request_id=str(getattr(request.state, "request_id", "")),
        db=db,
        settings=get_app_settings(request),
    )


async def seed_demo_tenant(db: AsyncSession, settings: Settings) -> None:
    """Create or re-key the demo tenant from DEMO_API_KEY (idempotent)."""
    if settings.demo_api_key is None:
        return
    digest = hash_api_key(settings.demo_api_key.get_secret_value())
    stmt = insert(Tenant).values(name=settings.demo_tenant_name, key_sha256=digest)
    stmt = stmt.on_conflict_do_update(
        index_elements=[Tenant.name], set_={"key_sha256": stmt.excluded.key_sha256}
    )
    await db.execute(stmt)
    await db.commit()
