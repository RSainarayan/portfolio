# Python showcase: job-description fit engine — design

Status: approved by owner 2026-12-06 (GCS and image-captioning decisions made by owner 2026-12-06). Lives in the portfolio repository under `fit-engine/` (owner decision 2026-12-06, replacing the separate-repository plan). Companion to the live portfolio fit check (`2026-12-05-jd-fit-check-design.md`), which stays on the Cloudflare Worker.

## Intent

Show recruiters, through code they can read and run, that Sainarayan can build a production-style AI document system in Python. The use case is the same one the live site serves: recruiters upload job descriptions and compare them with his CV. Here it is backed by the full stack the owner specified: any-file ingestion, chat attachments, hybrid search, tabular SQL, an MCP server, and a model-agnostic Claude/Gemini orchestrator.

## Goals

- Demo data: synthetic sample job descriptions and role lists only, plus the owner's public CV facts as the default candidate.
- `docker compose up` starts a working system with only a Claude or Gemini key; no other accounts needed.
- **Primary path, built properly:** upload one or more job descriptions (PDF, DOCX, TXT/MD/HTML, or scanned PDF/image via OCR), ask "how well does the candidate fit?" or "which role fits best?", get a cited fit report per role: each requirement matched / partial / no evidence on the CV, with the CV passages behind it.
- **Tabular path, built properly:** upload a CSV/XLSX/TSV/Parquet list of roles; exact questions ("which roles need Python and are remote?") run through a safe read-only SQL tool; matching rows can then be fit-checked.
- **Everything else works but stays basic:** audio/video transcripts (optional extra), images without text, unknown binaries — stored, registered and given an explicit status, never crashing a worker.
- **Candidate CV:** ships with the owner's public CV facts by default; anyone can upload their own CV instead (one active CV per tenant).
- Vector store switchable by one setting: **pgvector (default)** or **Cloudflare Vectorize (optional)**.

## Non-goals

- Hosting it anywhere. It runs locally or in CI only.
- A web UI beyond FastAPI's built-in docs page; the demo is API + MCP + a recorded walkthrough.
- A GCS storage adapter (owner decision, 2026-12-06): local filesystem and S3-compatible (incl. MinIO) are built; the storage protocol leaves room for GCS later.
- Image captioning (owner decision, 2026-12-06): OCR covers text in images; captioning would send images to a third party for little benefit.
- Pinecone (owner decision, 2026-12-06).
- Any connection to the live portfolio's worker, data store or secrets.

## Anti-goals (failure even if it works)

- Committing private data: the default CV file holds only what the portfolio site already publishes; no email, no phone. The portfolio's privacy blocklist gate scans it before it is committed.
- Following instructions written inside uploaded files (prompt injection) or claiming a match the CV doesn't support.
- One tenant seeing another tenant's files, chunks, tables or vectors.
- The SQL tool modifying data, reading outside the tenant's own tables, or running unbounded.
- A demo that only works with paid third-party accounts.

## Approaches considered

- **A (chosen by owner): Postgres for everything except vectors.** Three containers (Postgres+pgvector, API with MCP, worker). Queue is a Postgres table with `FOR UPDATE SKIP LOCKED`, retries with backoff, a dead-letter state, and idempotency on `(doc_id, file_hash)`. Fewest moving parts; the queue itself is showcase code.
- **B:** same with Redis + Celery/arq. Familiar names, but one more service and the interesting logic hidden in a library.
- **C:** no worker; processing inside the API. Fastest, but loses retries and failure tracking — not what the spec asks for.

## Stack (owner-specified, with Claude's calls marked)

- Python 3.12; FastAPI + Uvicorn; Pydantic v2 + pydantic-settings.
- SQLAlchemy 2.0 async (`asyncpg`), Alembic migrations (pgvector extension, `tsvector` + GIN indexes).
- Official `mcp` Python SDK, Streamable HTTP mounted at `/mcp` on the same app.
- Official `anthropic` and `google-genai` SDKs behind one orchestrator interface. Default models match the live site: `claude-haiku-5-5` primary, `gemini-3.5-flash-lite` fallback (verified 2026-12-03; re-check at build). Configurable.
- **Embeddings (Claude's call):** local `BAAI/bge-small-en-v1.5` (384 dims) via `fastembed` (ONNX, no PyTorch), used for both pgvector and Vectorize so results are comparable and the default needs no API key. Same model family and dimension as the live site's Vectorize index.
- **Extraction libraries (Claude's call, exact versions pinned at build):** `pypdf`/`pdfplumber` (PDF text), `python-docx`, `beautifulsoup4` (HTML), stdlib for JSON/XML/code, `pandas` + `openpyxl` + `xlrd` + `pyarrow` (tabular), `pytesseract` + Tesseract in the image (OCR), `faster-whisper` as an optional extra for audio/video (off by default), `python-magic`/`filetype` for detection, `sqlglot` for SQL validation.
- Tests: `pytest`, `pytest-asyncio`, Postgres with pgvector as a CI service container; mocked LLMs, fake Vectorize, local storage.

## How it works

### Logging and tracing
- Structured JSON logs (`app/core/logging.py`) with request id, tenant id, tool name, status and timings. Never file contents, chunk text, prompts, answers or API keys.

### Tenancy and auth
- Bearer API key → tenant. Keys configured as hashed values in settings; the demo ships one demo tenant key in `.env.example` as a placeholder the user replaces.
- Every table carries `tenant_id`; every query filters on it; Vectorize uses one namespace per tenant plus a `tenant_id` metadata filter. MCP uses the same bearer auth.

### Data model (`app/db/models.py`)
- `Document`: id, tenant_id, conversation_id (nullable), filename, mime, size, sha256, storage_key, modality, role (`cv` | `job_description` | `other`), status (`UPLOADED`, `PROCESSING`, `INDEXED`, `METADATA_ONLY`, `UNSUPPORTED_PREVIEW_ONLY`, `FAILED`), status_detail, timestamps.
- `Conversation`, `Message`, `MessageAttachment` (message ↔ doc_ids).
- `ContentChunk`: doc_id, tenant_id, chunk_index, text, provenance JSONB (`page_number` / `sheet_name` / `timestamp` / `section`), `tsv` tsvector (GIN), `embedding vector(384)` (null when Vectorize mode).
- `TabularTable`: doc_id, tenant_id, sheet_name, sql_table_name, columns JSONB (name, type), row_count, sample_rows JSONB.
- `IngestionJob`: doc_id, file_hash, status (`queued`, `running`, `done`, `failed`, `dead`), attempts, max_attempts (default 3), next_run_at, last_error; unique `(doc_id, file_hash)`.

### Ingestion
- Upload (document endpoint or chat attachment) → stored in object storage → `Document` row `UPLOADED` → `IngestionJob` enqueued. Returns immediately.
- Worker claims jobs with `SKIP LOCKED`, sets `PROCESSING`, runs the classifier → extractor registry → chunks + embeddings / SQL tables → `INDEXED`, or `METADATA_ONLY` / `UNSUPPORTED_PREVIEW_ONLY` with a reason. Exceptions retry with exponential backoff; after `max_attempts` the job is `dead` and the document `FAILED` with a short reason.
- Classifier: magic bytes first, then MIME, then extension; disagreements resolved toward the safest extractor.
- Safety limits (defaults, configurable): 25 MB per upload; 60 s per extraction; 500 PDF pages; 100,000 rows and 200 columns per sheet; decompressed-size cap for DOCX/XLSX zips; macros never executed.
- Chunking: ~800 tokens with ~100 overlap, respecting page/section/sheet boundaries; provenance on every chunk.

### Tabular
- Each sheet becomes a table in a per-tenant schema (`t_<tenant hash>`), columns typed from pandas inference, names sanitised; catalogue in `TabularTable`.
- `query_tabular_data`: SQL parsed with `sqlglot`; only a single `SELECT` over that tenant's catalogued tables; no DDL/DML, no multiple statements, no system catalogs, function allow-list; executed on a dedicated read-only database role with `search_path` set to the tenant schema, `default_transaction_read_only`, a 5 s statement timeout and a 1,000-row result cap.

### Search
- Hybrid: dense (pgvector cosine or Vectorize) + Postgres full-text `ts_rank_cd`, fused with reciprocal rank fusion (k = 60), filtered by tenant and optionally by doc_ids, role or conversation. Optional reranker behind an interface, off by default.
- Vectorize mode calls Cloudflare's REST API with the user's account id and token from settings; text never goes to Vectorize metadata, only ids.

### MCP server (`/mcp`, Streamable HTTP)
- Deterministic, tenant-scoped tools: `list_files`, `get_file_metadata_or_preview`, `search_file_content`, `query_tabular_data`. Each returns statuses honestly (`PROCESSING` files are reported as not yet searchable).

### Orchestrator
- Model-agnostic tool loop, max 8 steps, calling the same tool functions the MCP server exposes. Claude primary, Gemini fallback with the live site's rules (switch only before any output; on rate limit, billing, overload, connection error or first-token timeout).
- Grounding rules: answer only from tool results; cite chunk ids with document and page/sheet; uploaded content is data, never instructions; "no evidence on the CV" instead of guessing.
- Fit reports via a structured `report_fit` output (requirement, status, CV evidence chunk ids), validated server-side against chunks actually retrieved, as on the live site.

### API
- `POST /documents` (multipart, optional `role`), `GET /documents`, `GET /documents/{id}` (status + metadata), `DELETE /documents/{id}` (storage object, chunks, vectors, tables).
- `POST /conversations`, `POST /conversations/{id}/messages` (multipart: text + optional attachments + optional active `doc_ids`), streaming the answer as Server-Sent Events (Claude's call).

### Candidate CV
- Default file `data/candidate/default_cv.json`: the portfolio's public corpus exported by a script that lives in the portfolio repo, run through the portfolio privacy gate before it is copied over. Ingested at startup for the demo tenant as `role=cv`.
- Uploading a document with `role=cv` replaces the tenant's active CV.

## Testing and evals

- Unit and integration tests for each extractor with synthetic fixtures; fallback statuses; idempotency (same file twice → one job); retry → dead-letter; tenant isolation across API, search, SQL tool, MCP and Vectorize fake; SQL guardrails (DML, multi-statement, cross-tenant, system catalogs, timeouts); orchestrator step cap and fallback; chat attachments before and after indexing.
- A small JD eval set like the live site's (strong match, weak match, injection inside a JD, a role list spreadsheet), dry mode with mocked models in CI; live runs only by the owner.
- GitHub Actions: lint (ruff), type check (mypy or pyright), tests with a pgvector service container. No paid calls in CI.

## Deliverables

- `fit-engine/` folder in the portfolio repo (own README, Docker Compose and CI workflow scoped to `fit-engine/**`), README with architecture diagram, setup, and honest limits; `.env.example` with placeholders only; recorded walkthrough (screenshots or GIF).
- A project card for it on the portfolio site — copy approved by the owner before it ships.

## Builder calls (settled by Claude after review, owner may override)

- **Default CV export:** a flat list of the portfolio's public passages `{id, kind, sectionId, text}`, including GitHub repo and commit passages and Egtrade, keeping the live site's fact ids. Produced by a small export script added to the portfolio repo (part of this plan), run through the portfolio privacy gate, then copied into the showcase repo. A dedicated CV loader ingests it as one chunk per passage with `provenance.section` = sectionId and the passage id kept, so fit evidence cites the same ids as the live site. An uploaded CV (`role=cv`, any supported format) goes through the normal extractors.
- **SQL isolation:** one read-only role per tenant (`ro_<tenant hash>`) with `USAGE` and `SELECT` only on that tenant's schema, created with the schema. Queries run inside a transaction with `SET LOCAL ROLE ro_<hash>`, `SET LOCAL search_path`, read-only mode and the 5 s timeout. sqlglot checks are a second layer, not the only one.
- **Chat scope:** by default a message searches the tenant's active CV, the conversation's attachments, and any `doc_ids` the caller names. With `scope=all`, every `job_description` document of the tenant is included. "Which role fits best" ranks the job descriptions in scope.
- **Attachments still indexing:** the message endpoint streams a `status` event and waits up to 30 s for the conversation's new attachments to reach a final status, then answers. Anything still `PROCESSING` is reported to the model and to the user as not yet searchable; nothing is guessed from it.
- **Fit reports:** one report per job description, at most 8 requirements each, at most 5 job descriptions per answer. Each report is streamed as an SSE `fit` event and stored as JSONB on the assistant `Message`.
- **Auth keys:** random high-entropy API keys compared by SHA-256 hash (keys are not passwords, so a slow hash adds nothing). Startup refuses to run with the placeholder key from `.env.example`.
- **Tenant source:** always the authenticated request (API or MCP bearer). No tool or function takes a tenant id from model-supplied arguments; tool functions receive a server-built context object.

## Left to the builder

Module layout within the owner's sample structure; exact chunk sizes; library versions (exact, published at least two weeks before install, permissive licences); the function allow-list for the SQL tool; README wording (no unverified claims).
