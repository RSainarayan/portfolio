"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.routes.documents import router as documents_router
from app.core.config import Settings, get_settings, validate_for_startup
from app.core.context import ToolContext
from app.core.logging import configure_logging
from app.core.middleware import RequestContextMiddleware
from app.core.security import current_tenant, seed_demo_tenant
from app.db.models import Tenant
from app.db.session import create_engine, create_sessionmaker
from app.ingestion.candidate import ensure_default_cv
from app.search.embeddings import build_embedder
from app.storage import build_storage

logger = logging.getLogger("app")


async def load_demo_cv(sessionmaker: async_sessionmaker[AsyncSession], cfg: Settings) -> None:
    """Background startup task: give the demo tenant the default CV if it has
    no active CV. Runs off the request path; failures are logged, never raised
    (the next start tries again)."""
    try:
        async with sessionmaker() as db:
            tenant_id = await db.scalar(
                select(Tenant.id).where(Tenant.name == cfg.demo_tenant_name)
            )
            if tenant_id is None:
                return
            ctx = ToolContext(tenant_id=tenant_id, request_id="startup", db=db, settings=cfg)
            doc = await ensure_default_cv(ctx, cfg.default_cv_path)
            logger.info(
                "default cv checked",
                extra={"tenant_id": str(tenant_id), "loaded": doc is not None},
            )
    except Exception as exc:
        logger.error("default cv load failed", extra={"error_type": type(exc).__name__})


class HealthOut(BaseModel):
    status: str


class TenantOut(BaseModel):
    tenant_id: str
    name: str


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings if settings is not None else get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        validate_for_startup(cfg)
        engine = create_engine(cfg)
        app.state.engine = engine
        app.state.sessionmaker = create_sessionmaker(engine)
        app.state.storage = build_storage(cfg)
        # Lazy: the model is only loaded by the first embed call.
        app.state.embedder = build_embedder(cfg)
        app.state.default_cv_task = None
        try:
            if cfg.demo_api_key is None:
                logger.warning("DEMO_API_KEY is not set; demo tenant not seeded")
            else:
                async with app.state.sessionmaker() as db:
                    await seed_demo_tenant(db, cfg)
                if cfg.load_default_cv_on_startup:
                    app.state.default_cv_task = asyncio.create_task(
                        load_demo_cv(app.state.sessionmaker, cfg)
                    )
            logger.info("startup complete")
            yield
        finally:
            task = app.state.default_cv_task
            if task is not None and not task.done():
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            await engine.dispose()

    app = FastAPI(title="fit-engine", version="0.1.0", lifespan=lifespan)
    app.state.settings = cfg
    app.add_middleware(RequestContextMiddleware)

    @app.get("/health", response_model=HealthOut, tags=["meta"])
    async def health() -> HealthOut:
        return HealthOut(status="ok")

    @app.get("/v1/me", response_model=TenantOut, tags=["meta"])
    async def me(tenant: Annotated[Tenant, Depends(current_tenant)]) -> TenantOut:
        """Which tenant the bearer key belongs to (a cheap key check)."""
        return TenantOut(tenant_id=str(tenant.id), name=tenant.name)

    app.include_router(documents_router)

    return app


def _build_default_app() -> FastAPI:
    cfg = get_settings()
    configure_logging(cfg.log_level)
    return create_app(cfg)


app = _build_default_app()
