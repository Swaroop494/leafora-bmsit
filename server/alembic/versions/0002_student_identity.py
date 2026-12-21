"""Student identity fields and adopter tracking

Revision ID: 0002_student_identity
Revises: 0001_initial_schema
Create Date: 2026-12-20 00:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_student_identity"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("date_of_birth", sa.Date(), nullable=True))
    op.add_column("users", sa.Column("id_card_number", sa.String(32), nullable=True))
    op.add_column(
        "trees",
        sa.Column(
            "adopted_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("idx_trees_adopted_by_user_id", "trees", ["adopted_by_user_id"])


def downgrade() -> None:
    op.drop_index("idx_trees_adopted_by_user_id", table_name="trees")
    op.drop_column("trees", "adopted_by_user_id")
    op.drop_column("users", "id_card_number")
    op.drop_column("users", "date_of_birth")
