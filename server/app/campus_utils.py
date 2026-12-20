from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import nearest_points, polygonize, unary_union
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.config import settings
from app.models import CampusFeature, FeatureKind, FeatureSource, Tree

ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"

LAYER_TO_KIND: dict[str, FeatureKind] = {
    "boundary": FeatureKind.boundary,
    "building": FeatureKind.building,
    "path": FeatureKind.path,
    "zone": FeatureKind.zone,
    "sector": FeatureKind.zone,
    "green": FeatureKind.zone,
    "sports": FeatureKind.zone,
    "parking": FeatureKind.zone,
}


def load_osm_file() -> dict[str, Any]:
    path = Path(settings.campus_geojson_path)
    if not path.exists():
        return {"type": "FeatureCollection", "attribution": ATTRIBUTION, "features": []}
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def kind_from_properties(props: dict[str, Any]) -> FeatureKind:
    raw = str(props.get("kind") or props.get("layer") or "zone").lower()
    return LAYER_TO_KIND.get(raw, FeatureKind.zone)


def layer_from_feature(kind: FeatureKind, props: dict[str, Any]) -> str:
    layer = props.get("layer")
    if isinstance(layer, str) and layer in {
        "boundary",
        "building",
        "path",
        "green",
        "sports",
        "parking",
        "sector",
        "zone",
    }:
        return layer
    return kind.value


def _pick_sector_label_point(poly: Any, buildings_union: Any) -> tuple[float, float]:
    """Pick an interior (lat, lng) inside poly that maximizes clearance from buildings and edges."""
    minx, miny, maxx, maxy = poly.bounds
    best_pt = poly.representative_point()
    best_score = -1.0
    steps = 11
    for ix in range(1, steps):
        x = minx + (maxx - minx) * (ix / steps)
        for iy in range(1, steps):
            y = miny + (maxy - miny) * (iy / steps)
            pt = Point(x, y)
            if not poly.contains(pt):
                continue
            edge_dist = pt.distance(poly.exterior)
            if buildings_union is not None:
                if buildings_union.contains(pt):
                    bld_dist = 0.0
                else:
                    bld_dist = pt.distance(buildings_union)
                score = min(edge_dist, bld_dist * 1.5)
            else:
                score = edge_dist
            if score > best_score:
                best_score = score
                best_pt = pt
    return round(float(best_pt.y), 6), round(float(best_pt.x), 6)


def build_campus_sectors(features: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Partition the campus boundary along internal road/path divisions into Sector A, B, C..."""
    boundary_geom = None
    path_geoms: list[LineString] = []
    building_geoms: list[Any] = []

    for feat in features:
        geom_dict = feat.get("geometry")
        if not geom_dict:
            continue
        props = feat.get("properties") or {}
        layer = str(props.get("layer") or props.get("kind") or "").lower()
        geom_obj = shape(geom_dict)
        if geom_obj.is_empty:
            continue
        if layer == "boundary" and geom_obj.geom_type == "Polygon":
            boundary_geom = geom_obj
        elif layer == "path" and geom_obj.geom_type == "LineString":
            path_geoms.append(geom_obj)
        elif layer == "building":
            building_geoms.append(geom_obj)

    buildings_union = unary_union(building_geoms) if building_geoms else None

    if boundary_geom is None or not path_geoms:
        return []

    # Connect outer road junctions & endpoints cleanly to the nearest point on the campus boundary
    # so the internal road grid cleanly splits 100% of the campus polygon into sectors.
    ext_spurs: list[LineString] = []
    endpoint_pts: list[Point] = []
    for line in path_geoms:
        coords = list(line.coords)
        if len(coords) >= 2:
            endpoint_pts.append(Point(coords[0]))
            endpoint_pts.append(Point(coords[-1]))

    # Deduplicate nearby endpoints (~5m) and connect those within ~55m of the outer boundary
    seen_pts: list[Point] = []
    for pt in endpoint_pts:
        if any(pt.distance(s) < 0.00005 for s in seen_pts):
            continue
        seen_pts.append(pt)
        dist = pt.distance(boundary_geom.exterior)
        if 1e-9 < dist < 0.00052:
            _, nb = nearest_points(pt, boundary_geom.exterior)
            ext_spurs.append(LineString([(pt.x, pt.y), (nb.x, nb.y)]))

    # Also extend the northernmost western path end west to the boundary if it sits inside
    if seen_pts:
        nw_pt = min(seen_pts, key=lambda p: (-p.y, p.x))
        minx, _, _, _ = boundary_geom.bounds
        west_ray = LineString([(nw_pt.x, nw_pt.y), (minx - 0.001, nw_pt.y - 0.00025)])
        inter = west_ray.intersection(boundary_geom.exterior)
        if not inter.is_empty:
            _, nb = nearest_points(nw_pt, inter)
            ext_spurs.append(LineString([(nw_pt.x, nw_pt.y), (nb.x, nb.y)]))

    merged_lines = unary_union([boundary_geom.exterior, *path_geoms, *ext_spurs])
    polys = [
        p
        for p in polygonize(merged_lines)
        if p.geom_type == "Polygon" and p.area > 0 and boundary_geom.contains(p.representative_point())
    ]
    if not polys:
        return []

    # Merge tiny road slivers (< 6% of campus area) into the neighbor sharing the longest edge
    total_area = boundary_geom.area
    while len(polys) > 1:
        small = [i for i, p in enumerate(polys) if (p.area / total_area) < 0.06]
        if not small:
            break
        i = min(small, key=lambda idx: polys[idx].area)
        p = polys[i]
        best_j = None
        best_len = -1.0
        for j, q in enumerate(polys):
            if j == i:
                continue
            shared = p.boundary.intersection(q.boundary).length
            if shared > best_len:
                best_len = shared
                best_j = j
        if best_j is None or best_len <= 0:
            break
        merged_poly = unary_union([polys[best_j], p])
        if merged_poly.geom_type == "MultiPolygon":
            merged_poly = max(merged_poly.geoms, key=lambda g: g.area)
        polys[best_j] = merged_poly
        polys.pop(i)

    # Sort naturally in reading order: North-to-South bands (~35m tolerance), then West-to-East
    polys.sort(key=lambda p: (-round(p.centroid.y / 0.00035), p.centroid.x))

    sector_features: list[dict[str, Any]] = []
    for idx, poly in enumerate(polys):
        code = chr(ord("A") + idx) if idx < 26 else f"{idx + 1}"
        name = f"Sector {code}"
        lbl_lat, lbl_lng = _pick_sector_label_point(poly, buildings_union)
        sector_features.append(
            {
                "type": "Feature",
                "geometry": mapping(poly),
                "properties": {
                    "kind": "zone",
                    "layer": "sector",
                    "name": name,
                    "sector_code": code,
                    "label_point": [lbl_lat, lbl_lng],
                    "source": "osm",
                },
            }
        )
    return sector_features


def ensure_campus_sectors(db: Session) -> int:
    """Ensure Sector A, B, C... polygons exist in campus_features if none are present yet."""
    existing_sectors = (
        db.scalar(
            select(func.count(CampusFeature.id)).where(
                CampusFeature.kind == FeatureKind.zone,
                text("campus_features.properties->>'layer' = 'sector'"),
            )
        )
        or 0
    )
    if existing_sectors > 0:
        return existing_sectors

    fc = get_campus_feature_collection(db)
    sectors = build_campus_sectors(fc.get("features", []))
    for feat in sectors:
        props = dict(feat["properties"])
        cf = CampusFeature(
            id=uuid.uuid4(),
            kind=FeatureKind.zone,
            name=props["name"],
            source=FeatureSource.osm,
            geometry=func.ST_SetSRID(func.ST_GeomFromGeoJSON(json.dumps(feat["geometry"])), 4326),
            properties=props,
            updated_by=None,
        )
        db.add(cf)
    if sectors:
        db.commit()
    return len(sectors)


def import_osm_features_to_db(db: Session, replace: bool = False) -> int:
    data = load_osm_file()
    features = data.get("features", [])
    if not features:
        return 0

    if replace:
        db.query(CampusFeature).delete()
    else:
        existing = db.scalar(select(func.count(CampusFeature.id))) or 0
        if existing > 0:
            return existing

    inserted = 0
    for feat in features:
        geom_dict = feat.get("geometry")
        if not geom_dict:
            continue
        # Validate geometry with Shapely
        geom_obj = shape(geom_dict)
        if geom_obj.is_empty:
            continue
        props = dict(feat.get("properties") or {})
        kind = kind_from_properties(props)
        name = props.get("name")
        if isinstance(name, str):
            name = name.strip() or None
        else:
            name = None

        props["layer"] = layer_from_feature(kind, props)
        props["source"] = "osm"

        cf = CampusFeature(
            id=uuid.uuid4(),
            kind=kind,
            name=name,
            source=FeatureSource.osm,
            geometry=func.ST_SetSRID(func.ST_GeomFromGeoJSON(json.dumps(geom_dict)), 4326),
            properties=props,
            updated_by=None,
        )
        db.add(cf)
        inserted += 1

    db.commit()

    # Automatically derive Sector A, B, C... polygons from boundary + roads when not in file
    has_sector = any(
        str((f.get("properties") or {}).get("layer") or "").lower() == "sector"
        for f in features
    )
    if not has_sector:
        inserted += ensure_campus_sectors(db)

    return inserted


def get_campus_feature_collection(db: Session) -> dict[str, Any]:
    rows = db.execute(
        select(
            CampusFeature.id,
            CampusFeature.kind,
            CampusFeature.name,
            CampusFeature.source,
            CampusFeature.properties,
            func.ST_AsGeoJSON(CampusFeature.geometry).label("geojson"),
        )
    ).all()

    if not rows:
        data = load_osm_file()
        data.setdefault("attribution", ATTRIBUTION)
        raw_features = list(data.get("features") or [])
        has_sector = any(
            str((f.get("properties") or {}).get("layer") or "").lower() == "sector"
            for f in raw_features
        )
        if not has_sector:
            raw_features.extend(build_campus_sectors(raw_features))
        return {**data, "features": raw_features}

    features: list[dict[str, Any]] = []
    for row in rows:
        props = dict(row.properties or {})
        props["kind"] = row.kind.value
        props["layer"] = layer_from_feature(row.kind, props)
        props["name"] = row.name
        props["source"] = row.source.value
        features.append(
            {
                "type": "Feature",
                "id": str(row.id),
                "geometry": json.loads(row.geojson),
                "properties": props,
            }
        )

    return {
        "type": "FeatureCollection",
        "attribution": ATTRIBUTION,
        "features": features,
    }


def derive_zone_for_point(db: Session, lat: float, lng: float) -> str:
    """Derive a tree's sector/zone in PostGIS.

    Prefers campus sectors (Sector A, B, C...) when present, falling back to the
    nearest named building or zone.
    """
    point_geog = func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326)
    cast_pt = func.cast(point_geog, CampusFeature.geometry.type)

    # 1. Prefer containing/nearest campus sector polygon (Sector A, B, C...)
    sector_row = db.execute(
        select(CampusFeature.name)
        .where(
            CampusFeature.kind == FeatureKind.zone,
            text("campus_features.properties->>'layer' = 'sector'"),
            CampusFeature.name.is_not(None),
            func.length(func.trim(CampusFeature.name)) > 0,
        )
        .order_by(func.ST_Distance(CampusFeature.geometry, cast_pt))
        .limit(1)
    ).first()
    if sector_row and sector_row[0]:
        return str(sector_row[0]).strip()

    # 2. Fallback: nearest named building or zone
    row = db.execute(
        select(CampusFeature.name)
        .where(
            CampusFeature.kind.in_([FeatureKind.building, FeatureKind.zone]),
            CampusFeature.name.is_not(None),
            func.length(func.trim(CampusFeature.name)) > 0,
        )
        .order_by(func.ST_Distance(CampusFeature.geometry, cast_pt))
        .limit(1)
    ).first()

    if row and row[0]:
        return str(row[0]).strip()
    return "Campus Grounds"


def refresh_tree_zones(db: Session) -> int:
    """Recompute zone names for all trees based on current campus_features."""
    rows = db.execute(
        select(
            Tree.id,
            func.ST_Y(text("trees.location::geometry")).label("lat"),
            func.ST_X(text("trees.location::geometry")).label("lng"),
        )
    ).all()
    updated = 0
    for tree_id, lat, lng in rows:
        zone = derive_zone_for_point(db, float(lat), float(lng))
        tree = db.get(Tree, tree_id)
        if tree and tree.zone != zone:
            tree.zone = zone
            updated += 1
    if updated:
        db.commit()
    return updated


def get_campus_meta(db: Session) -> dict[str, Any]:
    """Derive bounding box, center, boundary polygon, and zone names from active campus data."""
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

    sector_names: list[str] = []
    other_zone_names: list[str] = []
    seen_zones: set[str] = set()
    for f in features:
        props = f.get("properties") or {}
        kind = props.get("kind") or props.get("layer")
        layer = props.get("layer")
        name = props.get("name")
        if kind in {"building", "zone", "green", "sports"} and isinstance(name, str):
            cleaned = name.strip()
            if cleaned and cleaned not in seen_zones:
                seen_zones.add(cleaned)
                if layer == "sector":
                    sector_names.append(cleaned)
                else:
                    other_zone_names.append(cleaned)
    sector_names.sort()
    zone_names = sector_names if sector_names else other_zone_names

    if boundary_feat and boundary_feat.get("geometry"):
        geom_obj = shape(boundary_feat["geometry"])
        min_lng, min_lat, max_lng, max_lat = geom_obj.bounds
        centroid = geom_obj.centroid
        return {
            "name": (boundary_feat.get("properties") or {}).get("name")
            or "BMS Institute of Technology and Management",
            "attribution": ATTRIBUTION,
            "bbox": [min_lng, min_lat, max_lng, max_lat],
            "bounds": {
                "minLat": min_lat,
                "maxLat": max_lat,
                "minLng": min_lng,
                "maxLng": max_lng,
            },
            "center": [centroid.y, centroid.x],
            "boundary": boundary_feat["geometry"],
            "zones": zone_names or ["Campus Grounds"],
        }

    # If no boundary feature exists yet, compute bbox across all features.
    all_bounds = [shape(f["geometry"]).bounds for f in features if f.get("geometry")]
    if all_bounds:
        min_lng = min(b[0] for b in all_bounds)
        min_lat = min(b[1] for b in all_bounds)
        max_lng = max(b[2] for b in all_bounds)
        max_lat = max(b[3] for b in all_bounds)
        return {
            "name": "BMS Institute of Technology and Management",
            "attribution": ATTRIBUTION,
            "bbox": [min_lng, min_lat, max_lng, max_lat],
            "bounds": {
                "minLat": min_lat,
                "maxLat": max_lat,
                "minLng": min_lng,
                "maxLng": max_lng,
            },
            "center": [(min_lat + max_lat) / 2, (min_lng + max_lng) / 2],
            "boundary": None,
            "zones": zone_names or ["Campus Grounds"],
        }

    return {
        "name": "BMS Institute of Technology and Management",
        "attribution": ATTRIBUTION,
        "bbox": None,
        "bounds": None,
        "center": None,
        "boundary": None,
        "zones": ["Campus Grounds"],
    }
