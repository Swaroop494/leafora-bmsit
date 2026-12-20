import { apiFetch, ApiError } from "./auth";

export type CampusLayer =
  "boundary" | "building" | "path" | "green" | "sports" | "parking" | "sector" | "zone";

export const SECTOR_PALETTE: string[] = [
  "#a3e635", // Sector A — lime
  "#38bdf8", // Sector B — sky
  "#f59e0b", // Sector C — amber
  "#c084fc", // Sector D — purple
  "#fb7185", // Sector E — rose
  "#2dd4bf", // Sector F — teal
  "#facc15", // Sector G — yellow
  "#60a5fa", // Sector H — blue
  "#34d399", // Sector I — emerald
  "#fb923c", // Sector J — orange
];

export function sectorColor(name: string | null | undefined, indexFallback = 0): string {
  if (name) {
    const m = /^Sector\s+([A-Z])$/i.exec(name.trim());
    if (m?.[1]) {
      const idx = m[1].toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0) return SECTOR_PALETTE[idx % SECTOR_PALETTE.length] ?? "#a3e635";
    }
  }
  return SECTOR_PALETTE[indexFallback % SECTOR_PALETTE.length] ?? "#a3e635";
}

export type CampusFeatureKind = "boundary" | "building" | "zone" | "path";

export interface GeoJsonGeometry {
  type: "Point" | "LineString" | "MultiLineString" | "Polygon" | "MultiPolygon";
  coordinates: unknown;
}

export interface CampusFeatureProperties {
  layer?: CampusLayer;
  kind?: CampusFeatureKind;
  name?: string | null;
  source?: "osm" | "manual";
  sector_code?: string;
  label_point?: [number, number];
  ref?: string;
  "building:levels"?: string;
  highway?: string;
  [key: string]: unknown;
}

export interface CampusFeature {
  type: "Feature";
  id?: string;
  geometry: GeoJsonGeometry;
  properties: CampusFeatureProperties;
}

export interface CampusFeatureCollection {
  type: "FeatureCollection";
  attribution?: string;
  bbox?: [number, number, number, number];
  features: CampusFeature[];
}

export interface CampusBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface CampusMeta {
  name: string;
  attribution: string;
  bbox: [number, number, number, number] | null;
  bounds: CampusBounds | null;
  center: [number, number] | null;
  boundary: GeoJsonGeometry | null;
  zones: string[];
}

export async function fetchCampusFeatures(): Promise<CampusFeatureCollection> {
  try {
    const res = await apiFetch("/campus/features");
    if (res.ok) {
      return (await res.json()) as CampusFeatureCollection;
    }
  } catch {
    // Fall back to static OSM GeoJSON file if backend is unavailable
  }

  const staticRes = await fetch("/data/campus.geojson");
  if (!staticRes.ok) {
    return {
      type: "FeatureCollection",
      attribution: "© OpenStreetMap contributors (ODbL)",
      features: [],
    };
  }
  return (await staticRes.json()) as CampusFeatureCollection;
}

export async function fetchCampusMeta(): Promise<CampusMeta> {
  try {
    const res = await apiFetch("/campus/meta");
    if (res.ok) {
      return (await res.json()) as CampusMeta;
    }
  } catch {
    // Fall back to deriving meta from static file
  }

  const fc = await fetchCampusFeatures();
  const bbox = fc.bbox ?? null;
  const boundaryFeat = fc.features.find(
    (f) => f.properties.layer === "boundary" || f.properties.kind === "boundary",
  );
  const zones = Array.from(
    new Set(
      fc.features
        .filter((f) =>
          ["building", "zone", "green", "sports"].includes(
            String(f.properties.kind ?? f.properties.layer ?? ""),
          ),
        )
        .map((f) => (typeof f.properties.name === "string" ? f.properties.name.trim() : ""))
        .filter(Boolean),
    ),
  );

  return {
    name:
      (typeof boundaryFeat?.properties.name === "string" && boundaryFeat.properties.name) ||
      "BMS Institute of Technology and Management",
    attribution: fc.attribution ?? "© OpenStreetMap contributors (ODbL)",
    bbox,
    bounds: bbox ? { minLng: bbox[0], minLat: bbox[1], maxLng: bbox[2], maxLat: bbox[3] } : null,
    center: bbox ? [(bbox[1] + bbox[3]) / 2, (bbox[0] + bbox[2]) / 2] : null,
    boundary: boundaryFeat?.geometry ?? null,
    zones: zones.length > 0 ? zones : ["Campus Grounds"],
  };
}

export async function saveCampusFeatures(
  fc: CampusFeatureCollection,
): Promise<CampusFeatureCollection> {
  const res = await apiFetch("/campus/features", {
    method: "PUT",
    body: JSON.stringify(fc),
  });
  if (!res.ok) {
    let msg = `Failed to save campus features (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) msg = data.detail;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as CampusFeatureCollection;
}

export async function resetCampusFeatures(): Promise<CampusFeatureCollection> {
  const res = await apiFetch("/campus/features/reset", {
    method: "POST",
  });
  if (!res.ok) {
    let msg = `Failed to reset campus features (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) msg = data.detail;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as CampusFeatureCollection;
}
