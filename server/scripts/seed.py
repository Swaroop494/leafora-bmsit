"""Seed OSM campus features and the 9 sample BMSIT&M campus trees into PostGIS.

Tree coordinates are computed deterministically from real campus boundary, green/lawn,
and building geometries from public/data/campus.geojson (never random coordinates),
and each tree's zone is derived via PostGIS nearest named building/zone.
"""

from __future__ import annotations

import json
import math
import os
import uuid
from datetime import datetime, timezone
from typing import Any

from shapely.geometry import Point, shape
from shapely.ops import unary_union
from sqlalchemy import func, select

from app.campus_utils import (
    derive_zone_for_point,
    ensure_campus_sectors,
    get_campus_feature_collection,
    import_osm_features_to_db,
    refresh_tree_zones,
)
from app.db import SessionLocal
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
from app.schemas import normalize_college_id
from app.security import hash_password

# Symptom penalties matching src/lib/trees.ts + disease-detection.ts
SYMPTOM_PARTS: dict[str, tuple[str, int]] = {
    "leafSpot": ("leaf", 22),
    "yellowing": ("leaf", 18),
    "sap": ("trunk", 25),
    "borer": ("trunk", 30),
    "girthLoss": ("trunk", 20),
    "dieback": ("crown", 35),
    "sparse": ("crown", 20),
    "compaction": ("site", 30),
}

DISEASE_NAMES: dict[str, str] = {
    "healthy": "No Pathological Foliar or Bark Lesions Detected",
    "earlyLeafSpot": "Early Leaf Spot (Cercospora / Alternaria)",
    "chlorosis": "Foliar Chlorosis & Nutrient Deficiency",
    "crownDieback": "Progressive Crown Dieback & Stagheading",
    "trunkBorer": "Stem Borer Infestation & Gummosis",
}

SAMPLE_TREES: list[dict[str, Any]] = [
    {
        "id": "LF-0001",
        "species": "Neem",
        "anchor_hint": "Main Block",
        "offset_deg": (0.00018, 0.00012),
        "adopted_by": "Swaroop Patil",
        "scans": [
            ("2026-06-02", 168.0, 11.0, [], None),
            ("2026-10-14", 167.0, 11.0, ["leafSpot"], "earlyLeafSpot"),
        ],
    },
    {
        "id": "LF-0002",
        "species": "Rain Tree",
        "anchor_hint": "green:0",
        "offset_deg": (0.0, 0.0),
        "adopted_by": "Prof. Chandrashekhar N",
        "scans": [("2026-09-01", 290.0, 16.0, [], None)],
    },
    {
        "id": "LF-0003",
        "species": "Gulmohar",
        "anchor_hint": "BS Narayan Block",
        "offset_deg": (0.00018, -0.00014),
        "adopted_by": None,
        "scans": [
            ("2026-05-10", 140.0, 9.0, ["sparse"], None),
            ("2026-10-20", 138.0, 9.0, ["sparse", "dieback", "compaction"], "crownDieback"),
        ],
    },
    {
        "id": "LF-0004",
        "species": "Peepal",
        "anchor_hint": "Silver Jubilee Block",
        "offset_deg": (-0.00018, 0.00014),
        "adopted_by": "Gagan KS",
        "scans": [("2026-08-11", 220.0, 14.0, ["yellowing"], "chlorosis")],
    },
    {
        "id": "LF-0005",
        "species": "Honge",
        "anchor_hint": "sports:0",
        "offset_deg": (0.00020, 0.00012),
        "adopted_by": None,
        "scans": [("2026-10-01", 120.0, 8.0, [], None)],
    },
    {
        "id": "LF-0006",
        "species": "African Tulip",
        "anchor_hint": "CV Raman Block",
        "offset_deg": (0.00016, 0.00018),
        "adopted_by": None,
        "scans": [
            ("2026-07-07", 150.0, 13.0, ["borer", "sap"], "trunkBorer"),
            ("2026-11-02", 146.0, 13.0, ["borer", "sap", "girthLoss", "dieback"], "trunkBorer"),
        ],
    },
    {
        "id": "LF-0007",
        "species": "Jamun",
        "anchor_hint": "BMS School of Architecture",
        "offset_deg": (-0.00016, -0.00015),
        "adopted_by": "Sneha Tapse",
        "scans": [("2026-09-19", 132.0, 10.0, ["leafSpot"], "earlyLeafSpot")],
    },
    {
        "id": "LF-0008",
        "species": "Indian Banyan",
        "anchor_hint": "green:1",
        "offset_deg": (0.0, 0.0),
        "adopted_by": "Madhurya B O",
        "scans": [("2026-08-01", 380.0, 18.0, [], None)],
    },
    {
        "id": "LF-0009",
        "species": "Tabebuia",
        "anchor_hint": "College Canteen A",
        "offset_deg": (0.00016, -0.00014),
        "adopted_by": None,
        "scans": [("2026-09-15", 95.0, 7.0, [], None)],
    },
]


def score_scan(symptoms: list[str], disease_id: str | None) -> tuple[dict[str, int], int, HealthCategory, str, str]:
    scores = {"leaf": 100, "trunk": 100, "crown": 100, "site": 100}
    for s in symptoms:
        part_impact = SYMPTOM_PARTS.get(s)
        if part_impact:
            part, impact = part_impact
            scores[part] = max(0, scores[part] - impact)
    overall = round(
        scores["leaf"] * 0.35
        + scores["trunk"] * 0.30
        + scores["crown"] * 0.25
        + scores["site"] * 0.10
    )
    if overall >= 80:
        cat = HealthCategory.Healthy
    elif overall >= 60:
        cat = HealthCategory.Watch
    elif overall >= 40:
        cat = HealthCategory.Stressed
    else:
        cat = HealthCategory.Critical

    did = disease_id or ("healthy" if not symptoms else "earlyLeafSpot")
    dname = DISEASE_NAMES.get(did, DISEASE_NAMES["healthy"])
    return scores, overall, cat, did, dname


def pick_campus_point(
    anchor_hint: str,
    offset_deg: tuple[float, float],
    boundary_geom: Any,
    buildings_union: Any,
    features: list[dict[str, Any]],
    fallback_index: int,
) -> tuple[float, float]:
    """Deterministically pick a (lat, lng) inside boundary_geom and outside building footprints."""
    target_geom = None
    if ":" in anchor_hint:
        layer_name, idx_str = anchor_hint.split(":", 1)
        idx = int(idx_str)
        matching = [
            f
            for f in features
            if (f.get("properties") or {}).get("layer") == layer_name
            or (f.get("properties") or {}).get("kind") == layer_name
        ]
        if idx < len(matching):
            target_geom = shape(matching[idx]["geometry"])
    else:
        for f in features:
            name = (f.get("properties") or {}).get("name") or ""
            if name.lower() == anchor_hint.lower():
                target_geom = shape(f["geometry"])
                break

    # If target is a green/lawn polygon, its representative point is already in open green space.
    if target_geom is not None and anchor_hint.startswith("green:"):
        pt = target_geom.representative_point()
        if boundary_geom.covers(pt) and (buildings_union is None or not buildings_union.contains(pt)):
            return float(pt.y), float(pt.x)

    # Otherwise search outward from the anchor's boundary/centroid so the tree sits right beside
    # the building or sports pitch on open campus ground, strictly inside the campus boundary.
    anchor_center = target_geom.centroid if target_geom is not None else boundary_geom.representative_point()
    base_lng, base_lat = anchor_center.x, anchor_center.y
    d_lat, d_lng = offset_deg

    # Try preferred direction first, then rings around the anchor.
    angles = [math.atan2(d_lat, d_lng)] + [i * (math.pi / 6) for i in range(12)]
    radii = [0.00018, 0.00028, 0.00040, 0.00055, 0.00075]

    for r in radii:
        for ang in angles:
            cand = Point(base_lng + math.cos(ang) * r, base_lat + math.sin(ang) * r)
            if boundary_geom.covers(cand) and (
                buildings_union is None or not buildings_union.buffer(0.00003).contains(cand)
            ):
                return float(cand.y), float(cand.x)

    # Guaranteed fallback: sample points on open space inside boundary minus buildings.
    open_ground = boundary_geom.difference(buildings_union) if buildings_union is not None else boundary_geom
    minx, miny, maxx, maxy = open_ground.bounds
    for step in range(1, 25):
        frac_x = ((fallback_index * 7 + step * 3) % 19 + 1) / 20.0
        frac_y = ((fallback_index * 5 + step * 11) % 19 + 1) / 20.0
        cand = Point(minx + (maxx - minx) * frac_x, miny + (maxy - miny) * frac_y)
        if open_ground.covers(cand):
            return float(cand.y), float(cand.x)

    pt = open_ground.representative_point()
    return float(pt.y), float(pt.x)


def seed_demo_student(db) -> None:
    raw_id = os.getenv("DEMO_STUDENT_COLLEGE_ID", "1TD24CS097")
    password = os.getenv("DEMO_STUDENT_PASSWORD", "LeaforaStudent1!")
    name = os.getenv("DEMO_STUDENT_NAME", "Demo Student").strip() or "Demo Student"
    college_id = normalize_college_id(raw_id)
    if len(password) < 8:
        raise RuntimeError("DEMO_STUDENT_PASSWORD must be at least 8 characters.")

    existing = db.scalar(select(User).where(User.college_id == college_id))
    if existing:
        existing.name = name
        existing.email = existing.email or "student@bmsit.in"
        existing.password_hash = hash_password(password)
        existing.role = UserRole.student
        db.commit()
        print(f"Demo student login restored: {college_id}")
        return

    db.add(
        User(
            id=uuid.uuid4(),
            college_id=college_id,
            name=name,
            email="student@bmsit.in",
            password_hash=hash_password(password),
            role=UserRole.student,
            created_at=utcnow(),
        )
    )
    db.commit()
    print(f"Created demo student: {college_id} ({name})")


def seed_database() -> None:
    db = SessionLocal()
    try:
        seed_demo_student(db)
        feature_count = import_osm_features_to_db(db, replace=False)
        sector_count = ensure_campus_sectors(db)
        print(f"Campus features ready in PostGIS: {feature_count} (sectors: {sector_count})")

        fc = get_campus_feature_collection(db)
        features = fc.get("features", [])
        boundary_feat = next(
            (
                f
                for f in features
                if (f.get("properties") or {}).get("kind") == "boundary"
                or (f.get("properties") or {}).get("layer") == "boundary"
            ),
            None,
        )
        if not boundary_feat:
            raise RuntimeError(
                "Cannot seed trees without a campus boundary. Run `pnpm campus:fetch` first."
            )

        boundary_geom = shape(boundary_feat["geometry"])
        building_geoms = [
            shape(f["geometry"])
            for f in features
            if (f.get("properties") or {}).get("kind") == "building"
            or (f.get("properties") or {}).get("layer") == "building"
        ]
        buildings_union = unary_union(building_geoms) if building_geoms else None

        admin_user = db.scalar(select(User).where(User.role == UserRole.admin).limit(1))
        creator_id = admin_user.id if admin_user else None

        seeded = 0
        for idx, item in enumerate(SAMPLE_TREES):
            if db.get(Tree, item["id"]) is not None:
                continue

            lat, lng = pick_campus_point(
                item["anchor_hint"],
                item["offset_deg"],
                boundary_geom,
                buildings_union,
                features,
                idx,
            )
            zone = derive_zone_for_point(db, lat, lng)

            tree = Tree(
                id=item["id"],
                species=item["species"],
                zone=zone,
                location=func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326),
                location_accuracy_m=4.5,
                created_by=creator_id,
                adopted_by=item["adopted_by"],
                adoption_date="2026-08-15" if item["adopted_by"] else None,
                created_at=utcnow(),
            )
            db.add(tree)

            candidates = [
                {"name": item["species"], "confidence": 92},
                {"name": "Honge", "confidence": 5},
                {"name": "Jamun", "confidence": 3},
            ]

            for date_str, girth_cm, height_m, symptoms, dis_id in item["scans"]:
                scores, overall, cat, detected_id, disease_name = score_scan(symptoms, dis_id)
                scan = Scan(
                    id=uuid.uuid4(),
                    tree_id=item["id"],
                    user_id=creator_id,
                    date=datetime.fromisoformat(f"{date_str}T09:00:00+00:00"),
                    girth_cm=girth_cm,
                    height_m=height_m,
                    symptoms=list(symptoms),
                    scores=scores,
                    score=overall,
                    category=cat,
                    detected_disease_id=detected_id,
                    disease_name=disease_name,
                    notes=None,
                    voice_note_key=None,
                    model_versions={"treeId": "demo-v1", "health": "demo-v1"},
                    review_status=ReviewStatus.approved,
                    candidates=candidates,
                )
                db.add(scan)
                for pk in (PhotoKey.leafFront, PhotoKey.bark, PhotoKey.whole):
                    db.add(
                        ScanPhoto(
                            id=uuid.uuid4(),
                            scan_id=scan.id,
                            photo_key=pk,
                            storage_key=f"seed/{item['id']}/{pk.value}.jpg",
                            width=1024,
                            height=768,
                        )
                    )

            if item["adopted_by"]:
                db.add(
                    StewardshipEntry(
                        id=uuid.uuid4(),
                        tree_id=item["id"],
                        user_id=creator_id,
                        date="2026-10-10",
                        steward_name=item["adopted_by"],
                        action_type="watering",
                        notes="Watered 50 liters around the dripline in evening.",
                    )
                )
                db.add(
                    StewardshipEntry(
                        id=uuid.uuid4(),
                        tree_id=item["id"],
                        user_id=creator_id,
                        date="2026-11-01",
                        steward_name=item["adopted_by"],
                        action_type="mulching",
                        notes="Applied 5 cm leaf mulch around root zone.",
                    )
                )

            seeded += 1
            print(f"  Seeded {item['id']} ({item['species']}) at ({lat:.6f}, {lng:.6f}) -> zone: {zone}")

        db.commit()
        reassigned = refresh_tree_zones(db)
        print(
            f"Seed complete: {seeded} new trees inserted, {reassigned} tree zones synced to sectors "
            f"(total {len(SAMPLE_TREES)} sample trees)."
        )
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
