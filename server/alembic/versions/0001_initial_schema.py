"""Initial Leafora PostGIS schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-06 00:00:00
"""

from typing import Sequence, Union

from alembic import op
import geoalchemy2
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")

    user_role = postgresql.ENUM("student", "admin", name="user_role", create_type=False)
    campus_feature_kind = postgresql.ENUM(
        "boundary", "building", "zone", "path", name="campus_feature_kind", create_type=False
    )
    campus_feature_source = postgresql.ENUM(
        "osm", "manual", name="campus_feature_source", create_type=False
    )
    health_category = postgresql.ENUM(
        "Healthy", "Watch", "Stressed", "Critical", name="health_category", create_type=False
    )
    review_status = postgresql.ENUM(
        "pending", "approved", "rejected", name="review_status", create_type=False
    )
    photo_key = postgresql.ENUM(
        "leafFront", "leafBack", "bark", "whole", "flower", name="photo_key", create_type=False
    )

    for enum_type in (
        user_role,
        campus_feature_kind,
        campus_feature_source,
        health_category,
        review_status,
        photo_key,
    ):
        enum_type.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("college_id", sa.String(16), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(255), nullable=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", user_role, nullable=False, server_default="student"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("last_login", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_users_college_id", "users", ["college_id"], unique=True)

    op.create_table(
        "allowed_students",
        sa.Column("college_id", sa.String(16), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
    )

    op.create_table(
        "campus_features",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("kind", campus_feature_kind, nullable=False),
        sa.Column("name", sa.String(200), nullable=True),
        sa.Column("source", campus_feature_source, nullable=False),
        sa.Column(
            "geometry",
            geoalchemy2.types.Geography(
                geometry_type="GEOMETRY", srid=4326, spatial_index=False
            ),
            nullable=False,
        ),
        sa.Column(
            "properties",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_campus_features_kind", "campus_features", ["kind"])
    op.create_index(
        "idx_campus_features_geometry",
        "campus_features",
        ["geometry"],
        postgresql_using="gist",
    )

    op.create_table(
        "trees",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("species", sa.String(120), nullable=False),
        sa.Column("zone", sa.String(120), nullable=False),
        sa.Column(
            "location",
            geoalchemy2.types.Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=False,
        ),
        sa.Column("location_accuracy_m", sa.Float(), nullable=True),
        sa.Column(
            "created_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("adopted_by", sa.String(120), nullable=True),
        sa.Column("adoption_date", sa.String(32), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_trees_zone", "trees", ["zone"])
    op.create_index("idx_trees_location", "trees", ["location"], postgresql_using="gist")

    op.create_table(
        "scans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "tree_id",
            sa.String(32),
            sa.ForeignKey("trees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "date", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")
        ),
        sa.Column("girth_cm", sa.Float(), nullable=False),
        sa.Column("height_m", sa.Float(), nullable=False),
        sa.Column(
            "symptoms",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::text[]"),
        ),
        sa.Column("scores", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("category", health_category, nullable=False),
        sa.Column("detected_disease_id", sa.String(80), nullable=True),
        sa.Column("disease_name", sa.String(160), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("voice_note_key", sa.String(255), nullable=True),
        sa.Column("model_versions", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("review_status", review_status, nullable=False, server_default="pending"),
        sa.Column(
            "candidates",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.create_index("ix_scans_tree_id", "scans", ["tree_id"])

    op.create_table(
        "scan_photos",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "scan_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("scans.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("photo_key", photo_key, nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
    )
    op.create_index("ix_scan_photos_scan_id", "scan_photos", ["scan_id"])

    op.create_table(
        "stewardship_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "tree_id",
            sa.String(32),
            sa.ForeignKey("trees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("date", sa.String(32), nullable=False),
        sa.Column("steward_name", sa.String(120), nullable=True),
        sa.Column("action_type", sa.String(40), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
    )
    op.create_index("ix_stewardship_entries_tree_id", "stewardship_entries", ["tree_id"])


def downgrade() -> None:
    op.drop_table("stewardship_entries")
    op.drop_table("scan_photos")
    op.drop_table("scans")
    op.drop_table("trees")
    op.drop_table("campus_features")
    op.drop_table("allowed_students")
    op.drop_table("users")
    for name in (
        "photo_key",
        "review_status",
        "health_category",
        "campus_feature_source",
        "campus_feature_kind",
        "user_role",
    ):
        op.execute(f"DROP TYPE IF EXISTS {name};")
