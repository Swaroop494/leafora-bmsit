from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from PIL import Image

from app.config import settings
from app.deps import get_current_user
from app.ml.analyzer import ModelUnavailable, get_analyzer, load_metrics
from app.ml.encoder import load_image
from app.models import User

router = APIRouter(prefix="/ml", tags=["ml"])


def _read(upload: UploadFile) -> Image.Image:
    payload = upload.file.read(settings.max_photo_bytes + 1)
    if len(payload) > settings.max_photo_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Each photo must be 8 MB or smaller.",
        )
    try:
        return load_image(payload)
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="That photo could not be read. Upload a JPEG, PNG or WebP image.",
        ) from exc


@router.get("/model")
def model_card() -> dict[str, Any]:
    """Which model is running and how it scored on photos it never trained on."""
    return load_metrics()


# A plain `def`, so FastAPI runs the CPU-bound inference in its worker threads.
@router.post("/analyze")
def analyze(
    leafFront: UploadFile = File(...),
    leafBack: UploadFile | None = File(None),
    flower: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    leaf = _read(leafFront)
    extra = [_read(photo) for photo in (leafBack, flower) if photo is not None]
    try:
        analyzer = get_analyzer()
    except ModelUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The recognition model is not installed on this server.",
        ) from exc
    return analyzer.analyze(leaf, extra)
