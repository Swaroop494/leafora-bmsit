from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, selectinload

from app.campus_utils import derive_zone_for_point
from app.config import settings
from app.db import get_db
from app.deps import get_current_user
from app.models import (
    HealthCategory,
    PhotoKey,
    ReviewStatus,
    Scan,
    ScanPhoto,
    StewardshipEntry,
    Tree,
    User,
    UserRole,
    utcnow,
)
from app.schemas import AdoptInput, ScanCreateInput, StewardshipCreateInput, TreeCreateInput

router = APIRouter(prefix="/trees", tags=["trees"])

TREE_NUMBER_LOCK = 0x1EAF


def serialize_tree(tree: Tree, lat: float, lng: float) -> dict[str, Any]:
    scans = sorted(tree.scans, key=lambda s: s.date)
    latest_candidates = scans[-1].candidates if scans and scans[-1].candidates else [
        {"name": tree.species, "confidence": 92}
    ]
    return {
        "id": tree.id,
        "species": tree.species,
        "candidates": latest_candidates,
        "lat": float(lat),
        "lng": float(lng),
        "zone": tree.zone,
        "adoptedBy": tree.adopted_by,
        "adoptionDate": tree.adoption_date,
        "scans": [
            {
                "id": str(s.id),
                "date": s.date.isoformat(),
                "girthCm": s.girth_cm,
                "heightM": s.height_m,
                "symptoms": list(s.symptoms or []),
                "scores": dict(s.scores or {}),
                "score": s.score,
                "category": s.category.value,
                "photos": [p.photo_key.value for p in s.photos],
                "photoUrls": {
                    p.photo_key.value: f"/api/media/{p.storage_key}"
                    for p in s.photos
                    if p.storage_key
                    and not p.storage_key.startswith("pending/")
                    and not p.storage_key.startswith("seed/")
                },
                "detectedDiseaseId": s.detected_disease_id,
                "diseaseName": s.disease_name,
                "notes": s.notes,
                "voiceNoteUrl": s.voice_note_key,
                "analysis": s.model_versions,
            }
            for s in scans
        ],
        "stewardshipLog": [
            {
                "id": str(st.id),
                "date": st.date,
                "stewardName": st.steward_name or "Campus Steward",
                "actionType": st.action_type,
                "notes": st.notes,
            }
            for st in tree.stewardship_entries
        ],
    }


def _load_tree_with_coords(db: Session, tree_id: str) -> tuple[Tree, float, float] | None:
    row = db.execute(
        select(
            Tree,
            func.ST_Y(text("trees.location::geometry")).label("lat"),
            func.ST_X(text("trees.location::geometry")).label("lng"),
        )
        .options(
            selectinload(Tree.scans).selectinload(Scan.photos),
            selectinload(Tree.stewardship_entries),
        )
        .where(Tree.id == tree_id)
    ).first()
    if not row:
        return None
    return row[0], float(row[1]), float(row[2])


@router.get("")
def list_trees(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.execute(
        select(
            Tree,
            func.ST_Y(text("trees.location::geometry")).label("lat"),
            func.ST_X(text("trees.location::geometry")).label("lng"),
        )
        .options(
            selectinload(Tree.scans).selectinload(Scan.photos),
            selectinload(Tree.stewardship_entries),
        )
        .order_by(Tree.id)
    ).all()
    return [serialize_tree(tree, float(lat), float(lng)) for tree, lat, lng in rows]


@router.get("/{tree_id}")
def get_tree(tree_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    found = _load_tree_with_coords(db, tree_id)
    if not found:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tree not found.")
    tree, lat, lng = found
    return serialize_tree(tree, lat, lng)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tree(
    payload: TreeCreateInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    # Held until commit, so two students saving at once can't be handed the same number.
    db.execute(select(func.pg_advisory_xact_lock(TREE_NUMBER_LOCK)))
    existing_ids = db.scalars(select(Tree.id)).all()
    max_num = 0
    for tid in existing_ids:
        if tid.startswith("LF-"):
            try:
                max_num = max(max_num, int(tid.split("-", 1)[1]))
            except ValueError:
                pass
    new_id = f"LF-{max_num + 1:04d}"

    derived_zone = derive_zone_for_point(db, payload.lat, payload.lng)
    zone = derived_zone if derived_zone != "Campus Grounds" or not payload.zone else payload.zone

    tree = Tree(
        id=new_id,
        species=payload.species,
        zone=zone,
        location=func.ST_SetSRID(func.ST_MakePoint(payload.lng, payload.lat), 4326),
        location_accuracy_m=payload.locationAccuracyM,
        created_by=user.id,
        created_at=utcnow(),
    )
    db.add(tree)

    sc = payload.scan
    scan = Scan(
        id=uuid.uuid4(),
        tree_id=new_id,
        user_id=user.id,
        date=sc.date or utcnow(),
        girth_cm=sc.girthCm,
        height_m=sc.heightM,
        symptoms=list(sc.symptoms),
        scores=dict(sc.scores),
        score=sc.score,
        category=HealthCategory(sc.category),
        detected_disease_id=sc.detectedDiseaseId,
        disease_name=sc.diseaseName,
        notes=sc.notes,
        voice_note_key=sc.voiceNoteKey,
        model_versions=sc.analysis.model_dump() if sc.analysis else None,
        review_status=ReviewStatus.pending,
        candidates=sc.candidates or payload.candidates,
    )
    db.add(scan)

    for pk in sc.photos:
        db.add(
            ScanPhoto(
                id=uuid.uuid4(),
                scan_id=scan.id,
                photo_key=PhotoKey(pk),
                storage_key=f"pending/{new_id}/{scan.id}/{pk}.jpg",
            )
        )

    db.commit()
    found = _load_tree_with_coords(db, new_id)
    assert found is not None
    return serialize_tree(*found)


@router.post("/{tree_id}/scans", status_code=status.HTTP_201_CREATED)
def add_scan(
    tree_id: str,
    payload: ScanCreateInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tree = db.get(Tree, tree_id)
    if not tree:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tree not found.")

    scan = Scan(
        id=uuid.uuid4(),
        tree_id=tree_id,
        user_id=user.id,
        date=payload.date or utcnow(),
        girth_cm=payload.girthCm,
        height_m=payload.heightM,
        symptoms=list(payload.symptoms),
        scores=dict(payload.scores),
        score=payload.score,
        category=HealthCategory(payload.category),
        detected_disease_id=payload.detectedDiseaseId,
        disease_name=payload.diseaseName,
        notes=payload.notes,
        voice_note_key=payload.voiceNoteKey,
        model_versions=payload.analysis.model_dump() if payload.analysis else None,
        review_status=ReviewStatus.pending,
        candidates=payload.candidates,
    )
    db.add(scan)
    for pk in payload.photos:
        db.add(
            ScanPhoto(
                id=uuid.uuid4(),
                scan_id=scan.id,
                photo_key=PhotoKey(pk),
                storage_key=f"pending/{tree_id}/{scan.id}/{pk}.jpg",
            )
        )
    db.commit()
    found = _load_tree_with_coords(db, tree_id)
    assert found is not None
    return serialize_tree(*found)


ALLOWED_PHOTO_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


@router.post("/{tree_id}/scans/{scan_id}/photos/{photo_key}")
async def upload_scan_photo(
    tree_id: str,
    scan_id: uuid.UUID,
    photo_key: PhotoKey,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    scan = db.scalar(
        select(Scan).options(selectinload(Scan.photos)).where(Scan.id == scan_id)
    )
    if not scan or scan.tree_id != tree_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan not found.")
    if scan.user_id and scan.user_id != user.id and user.role.value != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only upload photos for your own scans.",
        )

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Photo file is empty.")

    content_type = (file.content_type or "").lower()
    suffix = ALLOWED_PHOTO_TYPES.get(content_type)
    if not suffix:
        if payload.startswith(b"\xff\xd8\xff"):
            suffix = ".jpg"
        elif payload.startswith(b"\x89PNG\r\n\x1a\n"):
            suffix = ".png"
        elif payload.startswith(b"RIFF") and payload[8:12] == b"WEBP":
            suffix = ".webp"
        elif payload[:6] in (b"GIF87a", b"GIF89a"):
            suffix = ".gif"
    if not suffix:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPEG, PNG, WebP, or GIF tree photo.",
        )
    if len(payload) > settings.max_photo_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Each photo must be 8 MB or smaller.",
        )

    media_root = Path(settings.media_root)
    relative_key = f"{tree_id}/{scan_id}/{photo_key.value}{suffix}"
    dest = media_root / relative_key
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(payload)

    photo = db.scalar(
        select(ScanPhoto).where(ScanPhoto.scan_id == scan.id, ScanPhoto.photo_key == photo_key)
    )
    if photo is None:
        photo = ScanPhoto(
            id=uuid.uuid4(),
            scan_id=scan.id,
            photo_key=photo_key,
            storage_key=relative_key,
        )
        db.add(photo)
    else:
        photo.storage_key = relative_key
    db.commit()

    found = _load_tree_with_coords(db, tree_id)
    assert found is not None
    return serialize_tree(*found)


@router.post("/{tree_id}/adopt")
def adopt_tree(
    tree_id: str,
    payload: AdoptInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tree = db.get(Tree, tree_id)
    if not tree:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tree not found.")
    if (
        tree.adopted_by_user_id is not None
        and tree.adopted_by_user_id != user.id
        and user.role != UserRole.admin
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another student already looks after this tree.",
        )
    tree.adopted_by = payload.stewardName.strip()
    tree.adopted_by_user_id = user.id
    tree.adoption_date = utcnow().date().isoformat()
    db.commit()
    found = _load_tree_with_coords(db, tree_id)
    assert found is not None
    return serialize_tree(*found)


@router.delete("/{tree_id}/adopt")
def release_adoption(
    tree_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tree = db.get(Tree, tree_id)
    if not tree:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tree not found.")
    if tree.adopted_by is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tree is not adopted.")
    if tree.adopted_by_user_id != user.id and user.role != UserRole.admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the student who adopted this tree can release it.",
        )
    tree.adopted_by = None
    tree.adopted_by_user_id = None
    tree.adoption_date = None
    db.commit()
    found = _load_tree_with_coords(db, tree_id)
    assert found is not None
    return serialize_tree(*found)


@router.post("/{tree_id}/stewardship", status_code=status.HTTP_201_CREATED)
def add_stewardship(
    tree_id: str,
    payload: StewardshipCreateInput,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tree = db.get(Tree, tree_id)
    if not tree:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tree not found.")
    entry = StewardshipEntry(
        id=uuid.uuid4(),
        tree_id=tree_id,
        user_id=user.id,
        date=payload.date or utcnow().date().isoformat(),
        steward_name=payload.stewardName.strip(),
        action_type=payload.actionType,
        notes=payload.notes.strip(),
    )
    db.add(entry)
    db.commit()
    found = _load_tree_with_coords(db, tree_id)
    assert found is not None
    return serialize_tree(*found)
