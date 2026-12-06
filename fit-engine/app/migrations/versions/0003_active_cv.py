"""Tenants: the active CV (one per tenant).

Revision ID: 0003_active_cv
Revises: 0002_document_ingestion
Create Date: 2026-12-06 15:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_active_cv"
down_revision: str | None = "0002_document_ingestion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "tenants", sa.Column("active_cv_id", postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.create_foreign_key(
        op.f("fk_tenants_active_cv_id_documents"),
        "tenants",
        "documents",
        ["active_cv_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_tenants_active_cv_id_documents"), "tenants", type_="foreignkey")
    op.drop_column("tenants", "active_cv_id")
