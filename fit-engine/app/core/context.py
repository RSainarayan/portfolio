"""Server-built context handed to every tool function."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING
from uuid import UUID

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.core.config import Settings


@dataclass(frozen=True, slots=True)
class ToolContext:
    """Who is asking and with what resources.

    Built by the server from the authenticated request (REST or MCP bearer key);
    a tenant id is never taken from model-supplied arguments.
    """

    tenant_id: UUID
    request_id: str
    db: AsyncSession
    settings: Settings
