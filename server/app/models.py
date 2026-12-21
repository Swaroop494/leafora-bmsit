from __future__ import annotations

import enum
import uuid
from datetime import date, datetime, timezone
from typing import Any

from geoalchemy2 import Geography
from sqlalchemy import Date, DateTime, Enum, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, enum.Enum):
    student = "student"
    admin = "admin"


class FeatureKind(str, enum.Enum):
    boundary = "boundary"
    building = "building"
    zone = "zone"
    path = "path"


class FeatureSource(str, enum.Enum):
    osm = "osm"
    manual = "manual"


class HealthCategory(str, enum.Enum):
    Healthy = "Healthy"
    Watch = "Watch"
    Stressed = "Stressed"
    Critical = "Critical"


class ReviewStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class PhotoKey(str, enum.Enum):
    leafFront = "leafFront"
    leafBack = "leafBack"
    bark = "bark"
    whole = "whole"
    flower = "flower"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    college_id: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role"), default=UserRole.student, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Captured at student sign-in. Not verified yet: any value is accepted for now.
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    id_card_number: Mapped[str | None] = mapped_column(String(32), nullable=True)


class AllowedStudent(Base):
    __tablename__ = "allowed_students"

    college_id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)


class CampusFeature(Base):
    __tablename__ = "campus_features"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    kind: Mapped[FeatureKind] = mapped_column(
        Enum(FeatureKind, name="campus_feature_kind"), nullable=False, index=True
    )
    name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source: Mapped[FeatureSource] = mapped_column(
        Enum(FeatureSource, name="campus_feature_source"), nullable=False
    )
    geometry: Mapped[Any] = mapped_column(
        Geography(geometry_type="GEOMETRY", srid=4326, spatial_index=False), nullable=False
    )
    properties: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    __table_args__ = (
        Index("idx_campus_features_geometry", "geometry", postgresql_using="gist"),
    )


class Tree(Base):
    __tablename__ = "trees"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    species: Mapped[str] = mapped_column(String(120), nullable=False)
    zone: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    location: Mapped[Any] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False
    )
    location_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    adopted_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    adopted_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    adoption_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    scans: Mapped[list[Scan]] = relationship(
        back_populates="tree", cascade="all, delete-orphan", order_by="Scan.date"
    )
    stewardship_entries: Mapped[list[StewardshipEntry]] = relationship(
        back_populates="tree", cascade="all, delete-orphan", order_by="StewardshipEntry.date"
    )

    __table_args__ = (
        Index("idx_trees_location", "location", postgresql_using="gist"),
        Index("idx_trees_adopted_by_user_id", "adopted_by_user_id"),
    )


class Scan(Base):
    __tablename__ = "scans"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tree_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("trees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    girth_cm: Mapped[float] = mapped_column(Float, nullable=False)
    height_m: Mapped[float] = mapped_column(Float, nullable=False)
    symptoms: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, nullable=False)
    scores: Mapped[dict[str, float]] = mapped_column(JSONB, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[HealthCategory] = mapped_column(
        Enum(HealthCategory, name="health_category"), nullable=False
    )
    detected_disease_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    disease_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    voice_note_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    model_versions: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    review_status: Mapped[ReviewStatus] = mapped_column(
        Enum(ReviewStatus, name="review_status"), default=ReviewStatus.pending, nullable=False
    )
    candidates: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)

    tree: Mapped[Tree] = relationship(back_populates="scans")
    photos: Mapped[list[ScanPhoto]] = relationship(
        back_populates="scan", cascade="all, delete-orphan"
    )


class ScanPhoto(Base):
    __tablename__ = "scan_photos"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scan_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("scans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    photo_key: Mapped[PhotoKey] = mapped_column(
        Enum(PhotoKey, name="photo_key"), nullable=False
    )
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)

    scan: Mapped[Scan] = relationship(back_populates="photos")


class StewardshipEntry(Base):
    __tablename__ = "stewardship_entries"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tree_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("trees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    date: Mapped[str] = mapped_column(String(32), nullable=False)
    steward_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    action_type: Mapped[str] = mapped_column(String(40), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False)

    tree: Mapped[Tree] = relationship(back_populates="stewardship_entries")
