# fit-engine

Recruiters upload job descriptions (any file type) and get cited fit reports
against a candidate CV, through a REST/SSE API and an MCP server.

Status: under construction. Full documentation arrives with the final task.

## Quick start (development)

```bash
uv venv -p 3.12 && uv pip install -e ".[dev]"
cp .env.example .env   # then set DEMO_API_KEY to a long random value
ruff check . && mypy app && pytest -q
```

Tests need Postgres 16 with pgvector; point `TEST_DATABASE_URL` at an admin
connection (default `postgresql+asyncpg://postgres@localhost:5433/postgres`).

Licence: MIT.
