#!/usr/bin/env node
/**
 * Fetch BMS Institute of Technology and Management (BMSIT&M) campus geometry
 * from OpenStreetMap via Nominatim (1 request) + Overpass API (1 request).
 *
 * Data attribution: (c) OpenStreetMap contributors (ODbL)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "public", "data", "campus.geojson");

const USER_AGENT =
  "Leafora-BMSIT-CampusMapper/1.0 (+https://github.com/Swaroop494/leafora-bmsit; academic campus tree inventory)";

const NOMINATIM_QUERY =
  "BMS Institute of Technology and Management, Yelahanka, Bengaluru";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

// ---------------------------------------------------------------------------
// Geometry helpers (GeoJSON [lng, lat])
// ---------------------------------------------------------------------------

function isClosedRing(coords) {
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return first[0] === last[0] && first[1] === last[1];
}

function closeRing(coords) {
  if (coords.length < 3) return coords;
  if (isClosedRing(coords)) return coords;
  return [...coords, coords[0]];
}

function ringBbox(ring) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

function pointInRing(pt, ring) {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(pt, polygonCoords) {
  if (!polygonCoords.length || !pointInRing(pt, polygonCoords[0])) return false;
  for (let i = 1; i < polygonCoords.length; i++) {
    if (pointInRing(pt, polygonCoords[i])) return false;
  }
  return true;
}

function pointInBoundary(pt, boundaryGeom) {
  if (boundaryGeom.type === "Polygon") {
    return pointInPolygon(pt, boundaryGeom.coordinates);
  }
  if (boundaryGeom.type === "MultiPolygon") {
    return boundaryGeom.coordinates.some((poly) => pointInPolygon(pt, poly));
  }
  return false;
}

function geometryCentroid(geom) {
  let sumLng = 0;
  let sumLat = 0;
  let count = 0;
  const visit = (c) => {
    if (typeof c[0] === "number" && typeof c[1] === "number") {
      sumLng += c[0];
      sumLat += c[1];
      count++;
    } else if (Array.isArray(c)) {
      for (const item of c) visit(item);
    }
  };
  visit(geom.coordinates);
  return count > 0 ? [sumLng / count, sumLat / count] : null;
}

function segIntersect(a1, a2, b1, b2) {
  const [x1, y1] = a1;
  const [x2, y2] = a2;
  const [x3, y3] = b1;
  const [x4, y4] = b2;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-14) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, point: [x1 + t * (x2 - x1), y1 + t * (y2 - y1)] };
  }
  return null;
}

function getBoundaryRings(boundaryGeom) {
  if (boundaryGeom.type === "Polygon") return boundaryGeom.coordinates;
  if (boundaryGeom.type === "MultiPolygon") return boundaryGeom.coordinates.flat();
  return [];
}

/** Clip a LineString to the inside of boundaryGeom, returning LineString or MultiLineString or null. */
function clipLineToBoundary(coords, boundaryGeom) {
  const rings = getBoundaryRings(boundaryGeom);
  const segments = [];
  let current = [];

  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const hits = [];
    for (const ring of rings) {
      for (let j = 0; j < ring.length - 1; j++) {
        const hit = segIntersect(a, b, ring[j], ring[j + 1]);
        if (hit) hits.push(hit);
      }
    }
    hits.sort((u, v) => u.t - v.t);

    const pts = [a, ...hits.map((h) => h.point), b];
    for (let k = 0; k < pts.length - 1; k++) {
      const p1 = pts[k];
      const p2 = pts[k + 1];
      const mid = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      if (pointInBoundary(mid, boundaryGeom)) {
        if (current.length === 0) {
          current.push(p1, p2);
        } else {
          const prev = current[current.length - 1];
          if (Math.hypot(prev[0] - p1[0], prev[1] - p1[1]) < 1e-9) {
            current.push(p2);
          } else {
            if (current.length >= 2) segments.push(current);
            current = [p1, p2];
          }
        }
      } else if (current.length >= 2) {
        segments.push(current);
        current = [];
      } else {
        current = [];
      }
    }
  }
  if (current.length >= 2) segments.push(current);
  if (segments.length === 0) return null;
  if (segments.length === 1) return { type: "LineString", coordinates: segments[0] };
  return { type: "MultiLineString", coordinates: segments };
}

function polygonOverlapsBoundary(geom, boundaryGeom) {
  const centroid = geometryCentroid(geom);
  if (centroid && pointInBoundary(centroid, boundaryGeom)) return true;
  const rings = geom.type === "Polygon" ? [geom.coordinates[0]] : geom.coordinates.map((p) => p[0]);
  for (const ring of rings) {
    let insideCount = 0;
    for (const pt of ring) {
      if (pointInBoundary(pt, boundaryGeom)) insideCount++;
    }
    if (insideCount > 0 && insideCount >= ring.length * 0.4) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Overpass element -> GeoJSON conversion
// ---------------------------------------------------------------------------

/** Stitch way node sequences into closed rings for multipolygon relations. */
function stitchWays(wayCoordsList) {
  const remaining = wayCoordsList.filter((w) => w.length >= 2).map((w) => [...w]);
  const rings = [];

  while (remaining.length > 0) {
    let ring = remaining.shift();
    let changed = true;
    while (changed && !isClosedRing(ring)) {
      changed = false;
      const head = ring[0];
      const tail = ring[ring.length - 1];
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];
        if (tail[0] === cHead[0] && tail[1] === cHead[1]) {
          ring = ring.concat(cand.slice(1));
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (tail[0] === cTail[0] && tail[1] === cTail[1]) {
          ring = ring.concat([...cand].reverse().slice(1));
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (head[0] === cTail[0] && head[1] === cTail[1]) {
          ring = cand.concat(ring.slice(1));
          remaining.splice(i, 1);
          changed = true;
          break;
        }
        if (head[0] === cHead[0] && head[1] === cHead[1]) {
          ring = [...cand].reverse().concat(ring.slice(1));
          remaining.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    if (ring.length >= 4) rings.push(closeRing(ring));
  }
  return rings;
}

function elementToGeometry(el, nodeMap, wayMap) {
  if (el.type === "way") {
    const coords = (el.nodes || [])
      .map((id) => nodeMap.get(id))
      .filter(Boolean);
    if (coords.length < 2) return null;
    const tags = el.tags || {};
    const wantsArea =
      isClosedRing(coords) &&
      (tags.building ||
        tags.amenity ||
        tags.landuse ||
        tags.leisure ||
        tags.natural ||
        tags.area === "yes");
    if (wantsArea) {
      return { type: "Polygon", coordinates: [closeRing(coords)] };
    }
    return { type: "LineString", coordinates: coords };
  }

  if (el.type === "relation") {
    const outers = [];
    const inners = [];
    for (const m of el.members || []) {
      if (m.type !== "way") continue;
      const way = wayMap.get(m.ref);
      if (!way) continue;
      const coords = (way.nodes || []).map((id) => nodeMap.get(id)).filter(Boolean);
      if (coords.length < 2) continue;
      if (m.role === "inner") inners.push(coords);
      else outers.push(coords);
    }
    const outerRings = stitchWays(outers);
    if (outerRings.length === 0) return null;
    const innerRings = stitchWays(inners);
    if (outerRings.length === 1) {
      return { type: "Polygon", coordinates: [outerRings[0], ...innerRings] };
    }
    const polys = outerRings.map((outer) => {
      const holes = innerRings.filter((inner) => pointInRing(inner[0], outer));
      return [outer, ...holes];
    });
    return { type: "MultiPolygon", coordinates: polys };
  }

  return null;
}

function classifyElement(tags) {
  if (!tags) return null;
  const name = tags.name || tags["name:en"] || tags.alt_name || "";
  const isCampusTag =
    tags.amenity === "college" ||
    tags.amenity === "university" ||
    tags.landuse === "education";
  if (isCampusTag && /BMS\s*Institute|BMSIT/i.test(name)) {
    return "boundary";
  }
  if (tags.building && tags.building !== "no") {
    return "building";
  }
  if (tags.amenity === "parking") {
    return "parking";
  }
  if (
    tags.leisure === "pitch" ||
    tags.leisure === "sports_centre" ||
    tags.leisure === "track" ||
    tags.leisure === "stadium" ||
    tags.sport
  ) {
    return "sports";
  }
  if (
    tags.leisure === "park" ||
    tags.leisure === "garden" ||
    tags.landuse === "grass" ||
    tags.landuse === "meadow" ||
    tags.landuse === "forest" ||
    tags.landuse === "orchard" ||
    tags.natural === "wood" ||
    tags.natural === "grassland" ||
    tags.natural === "scrub"
  ) {
    return "green";
  }
  if (tags.highway) {
    return "path";
  }
  return null;
}

function polygonAreaApprox(geom) {
  const ringArea = (ring) => {
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    return Math.abs(a) / 2;
  };
  if (geom.type === "Polygon") return ringArea(geom.coordinates[0]);
  if (geom.type === "MultiPolygon") {
    return geom.coordinates.reduce((sum, p) => sum + ringArea(p[0]), 0);
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function geocodeCampus() {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", NOMINATIM_QUERY);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");

  console.log(`Geocoding via Nominatim: "${NOMINATIM_QUERY}"`);
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`Nominatim request failed with HTTP ${res.status}: ${await res.text()}`);
  }
  const candidates = await res.json();
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("Nominatim returned 0 candidates for BMSIT&M.");
  }

  console.log(`\nNominatim candidates (${candidates.length}):`);
  candidates.forEach((c, idx) => {
    console.log(
      `  [${idx + 1}] (${c.lat}, ${c.lon}) [${c.category}/${c.type}] importance=${Number(c.importance || 0).toFixed(3)} — ${c.display_name}`,
    );
  });

  // Prefer college/university/education match mentioning BMS Institute, else highest importance.
  const best =
    candidates.find(
      (c) =>
        /BMS\s*Institute|BMSIT/i.test(c.display_name || "") &&
        ["college", "university", "education", "school"].includes(c.type),
    ) ||
    candidates.find((c) => /BMS\s*Institute|BMSIT/i.test(c.display_name || "")) ||
    candidates[0];

  console.log(`\nSelected match: ${best.display_name} (${best.lat}, ${best.lon})`);
  return {
    lat: Number(best.lat),
    lng: Number(best.lon),
    displayName: best.display_name,
    boundingbox: best.boundingbox?.map(Number),
  };
}

async function queryOverpass(lat, lng) {
  // Single Overpass query fetching the campus polygon and all buildings, paths, parking, sports, green within 650m.
  const radius = 650;
  const query = `
[out:json][timeout:45];
(
  way["amenity"~"college|university"](around:${radius},${lat},${lng});
  relation["amenity"~"college|university"](around:${radius},${lat},${lng});
  way["landuse"="education"](around:${radius},${lat},${lng});
  relation["landuse"="education"](around:${radius},${lat},${lng});
  way["building"](around:${radius},${lat},${lng});
  relation["building"](around:${radius},${lat},${lng});
  way["highway"](around:${radius},${lat},${lng});
  way["amenity"="parking"](around:${radius},${lat},${lng});
  relation["amenity"="parking"](around:${radius},${lat},${lng});
  way["leisure"](around:${radius},${lat},${lng});
  relation["leisure"](around:${radius},${lat},${lng});
  way["landuse"~"grass|meadow|forest|orchard"](around:${radius},${lat},${lng});
  relation["landuse"~"grass|meadow|forest|orchard"](around:${radius},${lat},${lng});
  way["natural"~"wood|grassland|scrub"](around:${radius},${lat},${lng});
  relation["natural"~"wood|grassland|scrub"](around:${radius},${lat},${lng});
);
(._;>;);
out body;
`.trim();

  let lastError = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`\nQuerying Overpass API (${endpoint}) around (${lat.toFixed(5)}, ${lng.toFixed(5)})...`);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "User-Agent": USER_AGENT,
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!res.ok) {
        lastError = new Error(`Overpass ${endpoint} returned HTTP ${res.status}`);
        continue;
      }
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("All Overpass API endpoints failed.");
}

async function main() {
  const geo = await geocodeCampus();
  const overpass = await queryOverpass(geo.lat, geo.lng);
  const elements = overpass.elements || [];

  const nodeMap = new Map();
  const wayMap = new Map();
  for (const el of elements) {
    if (el.type === "node") nodeMap.set(el.id, [el.lon, el.lat]);
    else if (el.type === "way") wayMap.set(el.id, el);
  }

  // 1. Find campus boundary polygon matching /BMS Institute/i
  const boundaryCandidates = [];
  for (const el of elements) {
    if ((el.type !== "way" && el.type !== "relation") || !el.tags) continue;
    const layer = classifyElement(el.tags);
    if (layer !== "boundary") continue;
    const geom = elementToGeometry(el, nodeMap, wayMap);
    if (!geom || (geom.type !== "Polygon" && geom.type !== "MultiPolygon")) continue;
    boundaryCandidates.push({ el, geom, area: polygonAreaApprox(geom) });
  }

  if (boundaryCandidates.length === 0) {
    console.error("\nERROR: No OpenStreetMap campus boundary polygon matched /BMS Institute/i.");
    console.error(
      "Instead of using an invented outline, sign in as an admin and draw the campus boundary",
    );
    console.error("and buildings manually in the Campus Editor at: /admin/campus");
    process.exit(1);
  }

  boundaryCandidates.sort((a, b) => b.area - a.area);
  const primaryBoundary = boundaryCandidates[0];
  const boundaryGeom = primaryBoundary.geom;

  const features = [];
  const counts = {
    boundary: 0,
    building: 0,
    path: 0,
    green: 0,
    sports: 0,
    parking: 0,
  };

  features.push({
    type: "Feature",
    id: `osm-${primaryBoundary.el.type}-${primaryBoundary.el.id}`,
    geometry: boundaryGeom,
    properties: {
      layer: "boundary",
      name: primaryBoundary.el.tags?.name || "BMS Institute of Technology and Management",
      osm_id: `${primaryBoundary.el.type}/${primaryBoundary.el.id}`,
      source: "osm",
    },
  });
  counts.boundary++;

  // 2. Convert and clip interior features
  const seenIds = new Set([`${primaryBoundary.el.type}/${primaryBoundary.el.id}`]);

  for (const el of elements) {
    if ((el.type !== "way" && el.type !== "relation") || !el.tags) continue;
    const osmKey = `${el.type}/${el.id}`;
    if (seenIds.has(osmKey)) continue;

    const layer = classifyElement(el.tags);
    if (!layer || layer === "boundary") continue;

    const rawGeom = elementToGeometry(el, nodeMap, wayMap);
    if (!rawGeom) continue;

    let finalGeom = null;
    if (rawGeom.type === "LineString") {
      finalGeom = clipLineToBoundary(rawGeom.coordinates, boundaryGeom);
    } else if (rawGeom.type === "Polygon" || rawGeom.type === "MultiPolygon") {
      if (polygonOverlapsBoundary(rawGeom, boundaryGeom)) {
        finalGeom = rawGeom;
      }
    }

    if (!finalGeom) continue;
    seenIds.add(osmKey);

    const props = {
      layer,
      name: el.tags.name || el.tags["name:en"] || null,
      osm_id: osmKey,
      source: "osm",
    };

    if (layer === "building") {
      if (el.tags.ref) props.ref = el.tags.ref;
      if (el.tags["building:levels"]) props["building:levels"] = el.tags["building:levels"];
      if (el.tags.building && el.tags.building !== "yes") props.building = el.tags.building;
    } else if (layer === "path") {
      props.highway = el.tags.highway;
    } else if (layer === "sports") {
      if (el.tags.sport) props.sport = el.tags.sport;
      if (el.tags.leisure) props.leisure = el.tags.leisure;
    } else if (layer === "green") {
      if (el.tags.leisure) props.leisure = el.tags.leisure;
      if (el.tags.landuse) props.landuse = el.tags.landuse;
      if (el.tags.natural) props.natural = el.tags.natural;
    }

    features.push({
      type: "Feature",
      id: `osm-${el.type}-${el.id}`,
      geometry: finalGeom,
      properties: props,
    });
    counts[layer]++;
  }

  const rings = getBoundaryRings(boundaryGeom);
  const allPts = rings.flat();
  const bbox = ringBbox(allPts);

  const collection = {
    type: "FeatureCollection",
    attribution: "© OpenStreetMap contributors (ODbL)",
    generated_at: new Date().toISOString(),
    bbox,
    features,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(collection, null, 2) + "\n", "utf8");

  console.log(`\nWrote ${OUTPUT_PATH}`);
  console.log(`Attribution: (c) OpenStreetMap contributors (ODbL)`);
  console.log(`Campus bbox: [${bbox.map((n) => n.toFixed(6)).join(", ")}]`);
  console.log("Features per layer:");
  for (const [k, v] of Object.entries(counts)) {
    console.log(`  ${k.padEnd(10)}: ${v}`);
  }
}

main().catch((err) => {
  console.error("Failed to fetch campus GeoJSON:", err);
  process.exit(1);
});
