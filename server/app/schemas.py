from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

COLLEGE_ID_PATTERN = re.compile(r"^1TD\d{2}[A-Z]{2}\d{3}$")


def normalize_college_id(value: str) -> str:
    cleaned = value.strip().upper()
    if not COLLEGE_ID_PATTERN.match(cleaned):
        raise ValueError(
            "Invalid College ID format. Expected format like 1TD24CS097 (^1TD\\d{2}[A-Z]{2}\\d{3}$)."
        )
    return cleaned


class RegisterRequest(BaseModel):
    college_id: str = Field(..., min_length=1, max_length=16)
    name: str = Field(..., min_length=2, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    email: EmailStr | None = None

    @field_validator("college_id")
    @classmethod
    def check_college_id(cls, v: str) -> str:
        return normalize_college_id(v)

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class LoginRequest(BaseModel):
    college_id: str = Field(..., min_length=1, max_length=16)
    password: str | None = Field(default=None, max_length=128)

    @field_validator("college_id")
    @classmethod
    def check_college_id(cls, v: str) -> str:
        return normalize_college_id(v)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    college_id: str
    name: str
    email: str | None = None
    role: Literal["student", "admin"]
    created_at: datetime
    last_login: datetime | None = None


class CampusFeatureInput(BaseModel):
    type: Literal["Feature"] = "Feature"
    id: str | None = None
    geometry: dict[str, Any]
    properties: dict[str, Any] = Field(default_factory=dict)


class CampusFeaturesPayload(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[CampusFeatureInput]


class ScanCreateInput(BaseModel):
    date: datetime | None = None
    girthCm: float = Field(..., gt=0, lt=2000)
    heightM: float = Field(..., gt=0, lt=80)
    symptoms: list[str] = Field(default_factory=list)
    scores: dict[str, float]
    score: int = Field(..., ge=0, le=100)
    category: Literal["Healthy", "Watch", "Stressed", "Critical"]
    photos: list[Literal["leafFront", "leafBack", "bark", "whole", "flower"]] = Field(
        default_factory=list
    )
    detectedDiseaseId: str | None = None
    diseaseName: str | None = None
    notes: str | None = None
    voiceNoteKey: str | None = None
    candidates: list[dict[str, Any]] = Field(default_factory=list)


class TreeCreateInput(BaseModel):
    species: str = Field(..., min_length=1, max_length=120)
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    locationAccuracyM: float | None = None
    zone: str | None = None
    candidates: list[dict[str, Any]] = Field(default_factory=list)
    scan: ScanCreateInput


class AdoptInput(BaseModel):
    stewardName: str = Field(..., min_length=2, max_length=120)


class StewardshipCreateInput(BaseModel):
    stewardName: str = Field(..., min_length=2, max_length=120)
    actionType: Literal["watering", "mulching", "pruning", "compost", "observation"]
    notes: str = Field(..., min_length=1, max_length=1000)
    date: str | None = None
