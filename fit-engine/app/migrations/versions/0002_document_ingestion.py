"""Documents: role, conversation, modality; one document per (tenant, sha256).

Revision ID: 0002_document_ingestion
Revises: 0001_initial
Create Date: 2026-12-06 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_document_ingestion"
down_revision: str | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "documents",
        sa.Column(
            "role",
            sa.Enum(
                "cv",
                "job_description",
                "other",
                name="document_role",
                native_enum=False,
                create_constraint=True,
                length=32,
            ),
            server_default="other",
            nullable=False,
        ),
    )
    op.add_column(
        "documents",
        sa.Column("conversation_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column("documents", sa.Column("modality", sa.String(length=16), nullable=True))
    op.create_foreign_key(
        op.f("fk_documents_conversation_id_conversations"),
        "documents",
        "conversations",
        ["conversation_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_documents_conversation_id"), "documents", ["conversation_id"])
    op.create_unique_constraint(
        op.f("uq_documents_tenant_id_file_hash"), "documents", ["tenant_id", "file_hash"]
    )


def downgrade() -> None:
    op.drop_constraint(op.f("uq_documents_tenant_id_file_hash"), "documents", type_="unique")
    op.drop_index(op.f("ix_documents_conversation_id"), table_name="documents")
    op.drop_constraint(
        op.f("fk_documents_conversation_id_conversations"), "documents", type_="foreignkey"
    )
    op.drop_column("documents", "modality")
    op.drop_column("documents", "conversation_id")
    op.drop_column("documents", "role")
