from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from shapely.geometry import shape
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.campus_utils import (
    get_campus_feature_collection,
    get_campus_meta,
    import_osm_features_to_db,
    kind_from_properties,
    layer_from_feature,
    refresh_tree_zones,
)
from app.db import get_db
from app.deps import require_admin
from app.models import CampusFeature, FeatureSource, User, utcnow
from app.schemas import CampusFeaturesPayload

router = APIRouter(tags=["campus"])


@router.get("/campus/features")
def list_campus_features(db: Session = Depends(get_db)) -> dict[str, Any]:
    return get_campus_feature_collection(db)


@router.get("/campus/meta")
def campus_meta(db: Session = Depends(get_db)) -> dict[str, Any]:
    return get_campus_meta(db)


@router.get("/admin/campus")
def admin_campus_state(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return {
        "admin": admin.college_id,
        "features": get_campus_feature_collection(db),
        "meta": get_campus_meta(db),
    }


@router.put("/campus/features")
def save_campus_features(
    payload: CampusFeaturesPayload,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    validated: list[tuple[Any, dict[str, Any]]] = []
    for idx, feat in enumerate(payload.features):
        try:
            geom_obj = shape(feat.geometry)
            if geom_obj.is_empty:
                raise ValueError("Empty geometry")
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Feature #{idx + 1} has invalid GeoJSON geometry: {exc}",
            ) from exc
        validated.append((feat.geometry, dict(feat.properties or {})))

    db.query(CampusFeature).delete()
    now = utcnow()
    for geom_dict, props in validated:
        kind = kind_from_properties(props)
        raw_name = props.get("name")
        name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
        props["kind"] = kind.value
        props["layer"] = layer_from_feature(kind, props)
        props["name"] = name
        props["source"] = FeatureSource.manual.value
        if props["layer"] == "sector":
            rep = shape(geom_dict).representative_point()
            props["label_point"] = [round(float(rep.y), 6), round(float(rep.x), 6)]

        cf = CampusFeature(
            id=uuid.uuid4(),
            kind=kind,
            name=name,
            source=FeatureSource.manual,
            geometry=func.ST_SetSRID(func.ST_GeomFromGeoJSON(json.dumps(geom_dict)), 4326),
            properties=props,
            updated_by=admin.id,
            updated_at=now,
        )
        db.add(cf)

    db.commit()
    refresh_tree_zones(db)
    return get_campus_feature_collection(db)


@router.post("/campus/features/reset")
def reset_campus_features_to_osm(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    count = import_osm_features_to_db(db, replace=True)
    if count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No OSM campus.geojson file found on the server. Run `pnpm campus:fetch` first.",
        )
    refresh_tree_zones(db)
    return get_campus_feature_collection(db)
