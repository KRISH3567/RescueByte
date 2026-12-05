"""add media_blobs table for persistent sanitized image storage across ephemeral container restarts

Revision ID: c8f3a2b19e40
Revises: b7e2c1a94d10
Create Date: 2026-12-05 13:36:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.db.models


revision: str = "c8f3a2b19e40"
down_revision: Union[str, Sequence[str], None] = "b7e2c1a94d10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "media_blobs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("path_key", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=64), nullable=False),
        sa.Column("data_bytes", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("path_key"),
    )
    op.create_index(op.f("ix_media_blobs_path_key"), "media_blobs", ["path_key"], unique=True)


def downgrade() -> None:
    op.drop_index(op.f("ix_media_blobs_path_key"), table_name="media_blobs")
    op.drop_table("media_blobs")
