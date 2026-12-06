"""Application settings, loaded from the environment (and `.env` if present)."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# The value shipped in `.env.example`. Startup refuses it so nobody runs with a
# key that is published in the repository.
DEMO_API_KEY_PLACEHOLDER = "change-me-to-a-random-key"
MIN_API_KEY_LENGTH = 16

MB = 1024 * 1024


class ConfigError(RuntimeError):
    """Raised at startup when the configuration is unsafe or incomplete."""


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", frozen=True)

    # --- runtime ---------------------------------------------------------------
    database_url: str = "postgresql+asyncpg://fit:fit-local-dev-only@localhost:5432/fit_engine"
    log_level: str = "INFO"
    db_pool_size: int = Field(default=5, ge=1)

    # --- object storage ------------------------------------------------------------
    storage_backend: Literal["local", "s3"] = "local"
    storage_root: str = "data/storage"
    # S3-compatible (AWS S3, MinIO). Credentials come from the standard AWS_*
    # environment variables / instance role, never from this file.
    s3_bucket: str | None = None
    s3_endpoint_url: str | None = None
    s3_region: str | None = None

    # --- ingestion worker ------------------------------------------------------------
    job_lease_seconds: int = Field(default=120, gt=0)
    worker_poll_seconds: float = Field(default=1.0, gt=0)

    # --- auth --------------------------------------------------------------------
    demo_api_key: SecretStr | None = None
    demo_tenant_name: str = "demo"

    # --- limits (Global Constraints) ---------------------------------------------
    max_upload_bytes: int = Field(default=25 * MB, gt=0)
    extraction_timeout_seconds: float = Field(default=60, gt=0)
    max_pdf_pages: int = Field(default=500, gt=0)
    max_sheet_rows: int = Field(default=100_000, gt=0)
    max_sheet_columns: int = Field(default=200, gt=0)
    max_zip_decompressed_bytes: int = Field(default=200 * MB, gt=0)
    sql_statement_timeout_seconds: float = Field(default=5, gt=0)
    sql_result_row_cap: int = Field(default=1000, gt=0)
    orchestrator_max_steps: int = Field(default=8, gt=0)
    chat_attachment_wait_seconds: float = Field(default=30, ge=0)
    fit_report_max_requirements: int = Field(default=8, gt=0)
    fit_report_max_job_descriptions: int = Field(default=5, gt=0)
    job_max_attempts: int = Field(default=3, gt=0)

    # --- retrieval -----------------------------------------------------------------
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dimensions: int = 384
    # "fake" is a deterministic hash embedder for tests; never for real use.
    embedder: Literal["fastembed", "fake"] = "fastembed"
    # Where fastembed keeps the downloaded model (a volume in docker compose).
    embedding_cache_dir: str = "data/models"
    # Chunk window in words; ~350 words fit bge-small's 512-token input.
    chunk_max_words: int = Field(default=350, gt=0)
    chunk_overlap_words: int = Field(default=50, ge=0)
    embedding_batch_size: int = Field(default=32, gt=0)

    # --- OCR and transcripts -----------------------------------------------------
    # Images above this many pixels are refused (decompression-bomb guard).
    max_image_pixels: int = Field(default=40_000_000, gt=0)
    # Scanned PDF pages are rendered with their longest side scaled to this.
    ocr_render_max_side_px: int = Field(default=2200, gt=0)
    ocr_languages: str = "eng"
    # Audio/video transcription needs the optional `transcripts` extra
    # (faster-whisper) as well as this flag; off by default.
    transcripts_enabled: bool = False
    transcription_model: str = "base"
    transcription_cache_dir: str = "data/models"

    # --- candidate CV -------------------------------------------------------------
    default_cv_path: str = "data/candidate/default_cv.json"
    load_default_cv_on_startup: bool = True
    rrf_k: int = Field(default=60, gt=0)
    vector_store: Literal["pgvector", "vectorize"] = "pgvector"
    cf_account_id: str | None = None
    cf_api_token: SecretStr | None = None
    cf_vectorize_index: str | None = None

    # --- models --------------------------------------------------------------------
    primary_model: str = "claude-haiku-5-5"
    fallback_model: str = "gemini-3.5-flash-lite"
    first_token_timeout_seconds: float = Field(default=8, gt=0)
    anthropic_api_key: SecretStr | None = None
    gemini_api_key: SecretStr | None = None


def validate_for_startup(settings: Settings) -> None:
    """Refuse configurations that must never serve traffic."""
    key = settings.demo_api_key
    if key is not None:
        value = key.get_secret_value()
        if value.strip() == DEMO_API_KEY_PLACEHOLDER:
            raise ConfigError(
                "DEMO_API_KEY still holds the .env.example placeholder; "
                "set it to a long random value"
            )
        if len(value) < MIN_API_KEY_LENGTH:
            raise ConfigError(f"DEMO_API_KEY must be at least {MIN_API_KEY_LENGTH} characters")
    if settings.storage_backend == "s3" and not settings.s3_bucket:
        raise ConfigError("STORAGE_BACKEND=s3 needs S3_BUCKET")
    if settings.vector_store == "vectorize" and not (
        settings.cf_account_id and settings.cf_api_token and settings.cf_vectorize_index
    ):
        raise ConfigError(
            "VECTOR_STORE=vectorize needs CF_ACCOUNT_ID, CF_API_TOKEN and CF_VECTORIZE_INDEX"
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Process-wide settings read from the environment."""
    return Settings()
