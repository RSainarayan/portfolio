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

## Documents API

All routes need `Authorization: Bearer <key>`.

- `POST /v1/documents` (multipart: `file`, optional `role` = `cv` | `job_description` |
  `other`, optional `conversation_id`) -> `202 {id, status: "UPLOADED"}`; the same bytes
  uploaded again by the same tenant -> `200 {id, status, duplicate: true}` and no new job.
  Files over 25 MB -> `413`.
- `GET /v1/documents`, `GET /v1/documents/{id}`, `DELETE /v1/documents/{id}` (removes the
  stored file, chunks, vectors and tables). Other tenants' documents are `404`.

The worker (`python -m app.ingestion.worker`) claims jobs from a Postgres queue
(`FOR UPDATE SKIP LOCKED`, 120 s lease, retries after 2 s and 4 s, dead after 3 attempts)
and stops cleanly on SIGTERM after the current job.

Licence: MIT.
