"""Structured JSON logging with per-request context.

Log lines carry ids, names, statuses and timings only: never request bodies,
file contents, chunk text, prompts, answers or keys.
"""

from __future__ import annotations

import json
import logging
import sys
from contextvars import ContextVar, Token
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any


@dataclass(slots=True)
class LogContext:
    """Mutable per-request holder, so values set deep in a dependency are still
    visible to the middleware that logs the access line."""

    request_id: str | None = None
    tenant_id: str | None = None


_context: ContextVar[LogContext | None] = ContextVar("fit_engine_log_context", default=None)

# Attributes every LogRecord has; anything else came in through `extra=`.
_STANDARD_ATTRS = frozenset(
    vars(logging.LogRecord("x", logging.INFO, "x", 0, "x", None, None))
) | {"message", "asctime", "taskName", "color_message"}


def bind_request(request_id: str) -> Token[LogContext | None]:
    """Start a log context; pass the token to `reset_request` when done."""
    return _context.set(LogContext(request_id=request_id))


def reset_request(token: Token[LogContext | None]) -> None:
    _context.reset(token)


def current_log_context() -> LogContext | None:
    return _context.get()


def bind_tenant(tenant_id: str) -> None:
    ctx = _context.get()
    if ctx is not None:
        ctx.tenant_id = tenant_id


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        ctx = _context.get()
        if ctx is not None:
            payload["request_id"] = ctx.request_id
            payload["tenant_id"] = ctx.tenant_id
        for key, value in vars(record).items():
            if key not in _STANDARD_ATTRS and not key.startswith("_"):
                payload[key] = value
        if record.exc_info and record.exc_info[0] is not None:
            payload["exc_type"] = record.exc_info[0].__name__
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Send all logging (including uvicorn's) to stderr as JSON lines."""
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level.upper())
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        lg = logging.getLogger(name)
        lg.handlers.clear()
        lg.propagate = True
    # The access line comes from our middleware (no query strings, has ids).
    logging.getLogger("uvicorn.access").disabled = True
