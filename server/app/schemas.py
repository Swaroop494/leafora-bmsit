from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.usn import USN_HINT, USN_PATTERN, normalize_usn

# Kept under its original name: the identifier stored in `college_id` is the student's USN.
COLLEGE_ID_PATTERN = USN_PATTERN


def normalize_college_id(value: str) -> str:
    cleaned = normalize_usn(value)
    if not COLLEGE_ID_PATTERN.fullmatch(cleaned):
        raise ValueError(
            "Invalid USN. Use the format "
            f"{USN_HINT}: college code 1BY/1TD/1TE, year 24-26, a BMSIT&M branch code, "
            "and a roll number from 001 to 1200."
        )
    return cleaned


class RegisterRequest(BaseModel):
    college_id: str = Field(..., min_length=1, max_length=16)
    name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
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
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("college_id")
    @classmethod
    def check_college_id(cls, v: str) -> str:
        return normalize_college_id(v)


class StudentLoginRequest(BaseModel):
    """Student sign-in. Nothing is verified yet: any non-blank USN and ID, and any date, pass."""

    college_id: str = Field(..., min_length=1, max_length=64)
    date_of_birth: date
    id_card_number: str = Field(..., min_length=1, max_length=32)

    @field_validator("college_id")
    @classmethod
    def check_college_id(cls, v: str) -> str:
        cleaned = normalize_usn(v)
        if not cleaned:
            raise ValueError("Enter your USN.")
        # users.college_id is String(16).
        if len(cleaned) > 16:
            raise ValueError("USN is too long (16 characters at most).")
        return cleaned

    @field_validator("id_card_number")
    @classmethod
    def check_id_card(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Enter your ID card number.")
        return cleaned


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


HeatGrid = Annotated[
    list[Annotated[list[Annotated[float, Field(ge=0, le=1)]], Field(max_length=16)]],
    Field(max_length=16),
]


class ScanAnalysis(BaseModel):
    """What the recognition model reported for a scan; see app/ml/analyzer.py."""

    modelVersion: str = Field(..., max_length=80)
    recognised: bool
    otherConfidence: float = Field(..., ge=0, le=100)
    diseasedProbability: float = Field(..., ge=0, le=1)
    speciesHeat: HeatGrid
    healthHeat: HeatGrid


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
    analysis: ScanAnalysis | None = None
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
