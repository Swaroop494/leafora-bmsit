import "leaflet/dist/leaflet.css";

import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import {
  Circle,
  CircleMarker,
  GeoJSON as LeafletGeoJSON,
  MapContainer,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { GeoJsonObject, Feature as GeoFeature } from "geojson";
import { Compass, Layers, LocateFixed, Map as MapIcon, Satellite } from "lucide-react";
import {
  sectorColor,
  type CampusFeature,
  type CampusFeatureCollection,
  type CampusMeta,
} from "@/lib/campus";
import type { ZoneBiodiversity } from "@/lib/biodiversity";
import { hazardIndex, latest, type HealthCategory, type Tree } from "@/lib/trees";

export interface CampusLeafletMapProps {
  trees: Tree[];
  allTrees?: Tree[];
  campusFeatures: CampusFeatureCollection | null;
  campusMeta: CampusMeta | null;
  layer: "health" | "hazard" | "cooling" | "biodiversity";
  selectedId: string | null;
  onSelectTree: (id: string) => void;
  activeSector?: string | null;
  onSelectSector?: (sector: string | null) => void;
  zoneBiodiversity: ZoneBiodiversity[];
}

const HEALTH_COLORS: Record<HealthCategory, string> = {
  Healthy: "#16a34a",
  Watch: "#eab308",
  Stressed: "#f97316",
  Critical: "#dc2626",
};

const ESRI_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_ATTR =
  "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community | Campus data &copy; OpenStreetMap contributors (ODbL)";

const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTR = "&copy; OpenStreetMap contributors (ODbL)";

function featureLayerKey(f: CampusFeature): string {
  return String(f.properties.layer ?? f.properties.kind ?? "zone");
}

function getFeatureCenter(f: CampusFeature): [number, number] | null {
  try {
    const layer = L.geoJSON(f as unknown as GeoJsonObject);
    const bounds = layer.getBounds();
    if (!bounds.isValid()) return null;
    const c = bounds.getCenter();
    return [c.lat, c.lng];
  } catch {
    return null;
  }
}

function FitAndTrackZoom({
  bounds,
  onZoomChange,
}: {
  bounds: L.LatLngBoundsExpression | null;
  onZoomChange: (z: number) => void;
}) {
  const map = useMap();

  useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  });

  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);

  useEffect(() => {
    if (!bounds) return;
    const latLngBounds =
      bounds instanceof L.LatLngBounds ? bounds : L.latLngBounds(bounds as L.LatLngTuple[]);
    if (!latLngBounds.isValid()) return;
    map.fitBounds(latLngBounds, { padding: [24, 24], maxZoom: 18 });
    map.setMaxBounds(latLngBounds.pad(0.35));
  }, [bounds, map]);

  return null;
}

function FlyToLocation({ target }: { target: { lat: number; lng: number; seq: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 18), { duration: 0.9 });
  }, [map, target]);
  return null;
}

export default function CampusLeafletMap({
  trees,
  allTrees,
  campusFeatures,
  campusMeta,
  layer,
  selectedId,
  onSelectTree,
  activeSector = null,
  onSelectSector,
  zoneBiodiversity,
}: CampusLeafletMapProps) {
  const [baseMap, setBaseMap] = useState<"satellite" | "osm">("satellite");
  const [zoom, setZoom] = useState(17);
  const [showOverlayMenu, setShowOverlayMenu] = useState(false);
  const [visibleLayers, setVisibleLayers] = useState({
    boundary: true,
    sector: true,
    building: true,
    path: true,
    green: true,
  });

  const [userPos, setUserPos] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; seq: number } | null>(
    null,
  );
  const [locateMsg, setLocateMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const campusBounds = useMemo<L.LatLngBoundsExpression | null>(() => {
    if (campusMeta?.bounds) {
      const b = campusMeta.bounds;
      return [
        [b.minLat, b.minLng],
        [b.maxLat, b.maxLng],
      ];
    }
    if (campusFeatures && campusFeatures.features.length > 0) {
      try {
        const b = L.geoJSON(campusFeatures as unknown as GeoJsonObject).getBounds();
        if (b.isValid()) {
          return [
            [b.getSouth(), b.getWest()],
            [b.getNorth(), b.getEast()],
          ];
        }
      } catch {
        // ignore
      }
    }
    return null;
  }, [campusFeatures, campusMeta]);

  const initialCenter = useMemo<[number, number]>(() => {
    if (campusMeta?.center) return campusMeta.center;
    if (trees.length > 0) {
      const avgLat = trees.reduce((s, t) => s + t.lat, 0) / trees.length;
      const avgLng = trees.reduce((s, t) => s + t.lng, 0) / trees.length;
      return [avgLat, avgLng];
    }
    return [13.1337, 77.5682];
  }, [campusMeta, trees]);

  const grouped = useMemo(() => {
    const features = campusFeatures?.features ?? [];
    const boundary: CampusFeature[] = [];
    const sector: CampusFeature[] = [];
    const building: CampusFeature[] = [];
    const path: CampusFeature[] = [];
    const green: CampusFeature[] = [];
    for (const f of features) {
      const key = featureLayerKey(f);
      if (key === "boundary") boundary.push(f);
      else if (key === "sector") sector.push(f);
      else if (key === "building") building.push(f);
      else if (key === "path") path.push(f);
      else green.push(f);
    }
    sector.sort((a, b) =>
      String(a.properties.name ?? "").localeCompare(String(b.properties.name ?? "")),
    );
    return { boundary, sector, building, path, green };
  }, [campusFeatures]);

  const treeCountsBySector = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of allTrees ?? trees) {
      counts.set(t.zone, (counts.get(t.zone) ?? 0) + 1);
    }
    return counts;
  }, [allTrees, trees]);

  const sectorLabels = useMemo(() => {
    return grouped.sector
      .filter((f) => typeof f.properties.name === "string" && f.properties.name.trim().length > 0)
      .map((f, idx) => {
        const name = f.properties.name!.trim();
        const lp = f.properties.label_point;
        const center: [number, number] | null =
          Array.isArray(lp) &&
          lp.length === 2 &&
          typeof lp[0] === "number" &&
          typeof lp[1] === "number"
            ? [lp[0], lp[1]]
            : getFeatureCenter(f);
        return {
          id: f.id ?? `sec-${idx}`,
          name,
          color: sectorColor(name, idx),
          count: treeCountsBySector.get(name) ?? 0,
          center,
        };
      })
      .filter(
        (
          x,
        ): x is {
          id: string;
          name: string;
          color: string;
          count: number;
          center: [number, number];
        } => x.center !== null,
      );
  }, [grouped.sector, treeCountsBySector]);

  const buildingLabels = useMemo(() => {
    return grouped.building
      .filter((f) => typeof f.properties.name === "string" && f.properties.name.trim().length > 0)
      .map((f, idx) => ({
        id: f.id ?? `bld-${idx}`,
        name: f.properties.name!.trim(),
        center: getFeatureCenter(f),
      }))
      .filter(
        (x): x is { id: string; name: string; center: [number, number] } => x.center !== null,
      );
  }, [grouped.building]);

  const zoneHotspots = useMemo(() => {
    if (layer !== "biodiversity") return [];
    const byZone = new Map<string, Tree[]>();
    for (const t of trees) {
      const arr = byZone.get(t.zone) ?? [];
      arr.push(t);
      byZone.set(t.zone, arr);
    }
    return zoneBiodiversity
      .map((zb) => {
        const zTrees = byZone.get(zb.zone) ?? [];
        if (zTrees.length === 0) return null;
        const lat = zTrees.reduce((s, t) => s + t.lat, 0) / zTrees.length;
        const lng = zTrees.reduce((s, t) => s + t.lng, 0) / zTrees.length;
        return { ...zb, lat, lng };
      })
      .filter((x): x is ZoneBiodiversity & { lat: number; lng: number } => x !== null);
  }, [layer, trees, zoneBiodiversity]);

  function handleLocateMe() {
    if (!navigator.geolocation) {
      setLocateMsg("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    setLocateMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        setUserPos({ lat, lng, accuracy });
        setFlyTarget({ lat, lng, seq: Date.now() });
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocateMsg("Location permission denied. Enable GPS over HTTPS to locate yourself.");
        } else {
          setLocateMsg("Could not acquire GPS fix. Try moving outdoors.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  }

  return (
    <div className="relative h-[540px] w-full overflow-hidden rounded-md border bg-card shadow-sm md:h-[640px]">
      <MapContainer
        center={initialCenter}
        zoom={17}
        minZoom={16}
        maxZoom={20}
        scrollWheelZoom
        className="z-0 h-full w-full"
      >
        <FitAndTrackZoom bounds={campusBounds} onZoomChange={setZoom} />
        <FlyToLocation target={flyTarget} />

        {baseMap === "satellite" ? (
          <TileLayer
            key="esri"
            url={ESRI_URL}
            attribution={ESRI_ATTR}
            maxZoom={20}
            maxNativeZoom={19}
          />
        ) : (
          <TileLayer
            key="osm"
            url={OSM_URL}
            attribution={OSM_ATTR}
            maxZoom={20}
            maxNativeZoom={19}
          />
        )}

        {/* Campus Sectors (Sector A, B, C...) */}
        {visibleLayers.sector && grouped.sector.length > 0 && (
          <LeafletGeoJSON
            key={`sector-${grouped.sector.length}-${activeSector ?? "all"}-${baseMap}`}
            data={
              {
                type: "FeatureCollection",
                features: grouped.sector as unknown as GeoFeature[],
              } as GeoJsonObject
            }
            style={(feat) => {
              const name = String(feat?.properties?.name ?? "");
              const col = sectorColor(name);
              const isSelected = activeSector === name;
              const isDimmed = activeSector !== null && !isSelected;
              return {
                color: col,
                weight: isSelected ? 3 : 1.8,
                dashArray: isSelected ? undefined : "6 4",
                opacity: isDimmed ? 0.35 : 0.9,
                fillColor: col,
                fillOpacity: isSelected ? 0.24 : isDimmed ? 0.04 : 0.11,
              };
            }}
            onEachFeature={(feat, leafletLayer) => {
              const name = typeof feat.properties?.name === "string" ? feat.properties.name : null;
              if (!name || !onSelectSector) return;
              leafletLayer.on("click", () => {
                onSelectSector(activeSector === name ? null : name);
              });
            }}
          />
        )}

        {/* Campus Boundary */}
        {visibleLayers.boundary && grouped.boundary.length > 0 && (
          <LeafletGeoJSON
            key={`boundary-${grouped.boundary.length}-${baseMap}`}
            data={
              {
                type: "FeatureCollection",
                features: grouped.boundary as unknown as GeoFeature[],
              } as GeoJsonObject
            }
            style={{
              color: baseMap === "satellite" ? "#bef264" : "#047857",
              weight: 2.5,
              dashArray: "8 6",
              fillColor: "#10b981",
              fillOpacity: 0.04,
            }}
          />
        )}

        {/* Green, Sports & Parking Zones */}
        {visibleLayers.green && grouped.green.length > 0 && (
          <LeafletGeoJSON
            key={`green-${grouped.green.length}`}
            data={
              {
                type: "FeatureCollection",
                features: grouped.green as unknown as GeoFeature[],
              } as GeoJsonObject
            }
            style={(feat) => {
              const lyr = String(feat?.properties?.layer ?? "green");
              if (lyr === "sports") {
                return {
                  color: "#38bdf8",
                  weight: 1.5,
                  fillColor: "#0284c7",
                  fillOpacity: 0.18,
                };
              }
              if (lyr === "parking") {
                return {
                  color: "#94a3b8",
                  weight: 1.2,
                  fillColor: "#64748b",
                  fillOpacity: 0.22,
                };
              }
              return {
                color: "#22c55e",
                weight: 1.5,
                fillColor: "#16a34a",
                fillOpacity: 0.22,
              };
            }}
          />
        )}

        {/* Campus Paths */}
        {visibleLayers.path && grouped.path.length > 0 && (
          <LeafletGeoJSON
            key={`path-${grouped.path.length}-${baseMap}`}
            data={
              {
                type: "FeatureCollection",
                features: grouped.path as unknown as GeoFeature[],
              } as GeoJsonObject
            }
            style={{
              color: baseMap === "satellite" ? "#fde68a" : "#78716c",
              weight: 2,
              opacity: 0.75,
            }}
          />
        )}

        {/* Campus Buildings */}
        {visibleLayers.building && grouped.building.length > 0 && (
          <LeafletGeoJSON
            key={`building-${grouped.building.length}-${baseMap}`}
            data={
              {
                type: "FeatureCollection",
                features: grouped.building as unknown as GeoFeature[],
              } as GeoJsonObject
            }
            style={{
              color: baseMap === "satellite" ? "#f8fafc" : "#334155",
              weight: 1.5,
              fillColor: baseMap === "satellite" ? "#0f172a" : "#cbd5e1",
              fillOpacity: baseMap === "satellite" ? 0.35 : 0.45,
            }}
          />
        )}

        {/* Sector Labels (Sector A, B, C...) */}
        {visibleLayers.sector &&
          sectorLabels.map((s) => {
            const isSelected = activeSector === s.name;
            return (
              <CircleMarker
                key={s.id}
                center={s.center}
                radius={1}
                pathOptions={{ opacity: 0, fillOpacity: 0 }}
                interactive={false}
              >
                <Tooltip
                  permanent
                  direction="center"
                  className={`leafora-sector-label${isSelected ? " leafora-sector-label-active" : ""}`}
                >
                  <span style={{ color: isSelected ? undefined : s.color }}>●</span> {s.name}
                  {s.count > 0 ? ` · ${s.count}` : ""}
                </Tooltip>
              </CircleMarker>
            );
          })}

        {/* Building Name Labels — shown from zoom 17+ */}
        {visibleLayers.building &&
          zoom >= 17 &&
          buildingLabels.map((b) => (
            <CircleMarker
              key={b.id}
              center={b.center}
              radius={1}
              pathOptions={{ opacity: 0, fillOpacity: 0 }}
              interactive={false}
            >
              <Tooltip permanent direction="center" className="leafora-building-label">
                {b.name}
              </Tooltip>
            </CircleMarker>
          ))}

        {/* Biodiversity Zone Hotspots Overlay */}
        {layer === "biodiversity" &&
          zoneHotspots.map((z) => (
            <Circle
              key={`bio-${z.zone}`}
              center={[z.lat, z.lng]}
              radius={38}
              pathOptions={{
                color: "#10b981",
                weight: 2,
                dashArray: "5 5",
                fillColor: "#10b981",
                fillOpacity: 0.16,
              }}
            >
              <Tooltip permanent direction="top" className="leafora-zone-tooltip">
                {z.zone}: H&apos; {z.shannonIndex} ({z.nativePercentage}% native)
              </Tooltip>
            </Circle>
          ))}

        {/* Tree Markers & Thematic Layers */}
        {trees.map((t) => {
          const s = latest(t);
          const hz = hazardIndex(s);
          const isSelected = selectedId === t.id;
          const color = HEALTH_COLORS[s.category];
          const coolingDrop = (1.5 + (s.heightM / 40) * 2.7).toFixed(1);

          return (
            <div key={t.id}>
              {layer === "cooling" && (
                <Circle
                  center={[t.lat, t.lng]}
                  radius={Math.max(8, s.heightM * 1.25)}
                  pathOptions={{
                    color: "#06b6d4",
                    weight: 1.5,
                    dashArray: "4 4",
                    fillColor: "#06b6d4",
                    fillOpacity: 0.22,
                  }}
                >
                  <Tooltip direction="top">
                    {t.species} · -{coolingDrop}°C canopy shade
                  </Tooltip>
                </Circle>
              )}

              {layer === "hazard" && hz >= 50 && (
                <Circle
                  center={[t.lat, t.lng]}
                  radius={14}
                  pathOptions={{
                    color: "#dc2626",
                    weight: 2.5,
                    fillColor: "#dc2626",
                    fillOpacity: 0.2,
                  }}
                />
              )}

              <CircleMarker
                center={[t.lat, t.lng]}
                radius={isSelected ? 11 : 8}
                pathOptions={{
                  color: "#ffffff",
                  weight: isSelected ? 3 : 2,
                  fillColor: color,
                  fillOpacity: 0.95,
                }}
                eventHandlers={{
                  click: () => onSelectTree(t.id),
                }}
              >
                <Tooltip direction="top" offset={[0, -8]}>
                  <div className="font-sans text-xs">
                    <div className="font-semibold">
                      {t.species} <span className="font-mono opacity-75">({t.id})</span>
                    </div>
                    <div className="text-[11px] opacity-80">
                      {t.zone} · {s.category} ({s.score}/100)
                    </div>
                  </div>
                </Tooltip>
              </CircleMarker>
            </div>
          );
        })}

        {/* User GPS Blue Dot + Accuracy Circle */}
        {userPos && (
          <>
            <Circle
              center={[userPos.lat, userPos.lng]}
              radius={Math.max(userPos.accuracy, 5)}
              pathOptions={{
                color: "#2563eb",
                weight: 1,
                fillColor: "#3b82f6",
                fillOpacity: 0.18,
              }}
            />
            <CircleMarker
              center={[userPos.lat, userPos.lng]}
              radius={7}
              pathOptions={{
                color: "#ffffff",
                weight: 2.5,
                fillColor: "#2563eb",
                fillOpacity: 1,
              }}
            >
              <Tooltip direction="top">You are here (±{Math.round(userPos.accuracy)}m)</Tooltip>
            </CircleMarker>
          </>
        )}
      </MapContainer>

      {/* Top-Right Controls: Base Map Toggle, Overlays, Locate Me */}
      <div className="pointer-events-auto absolute right-3 top-3 z-[400] flex flex-col items-end gap-2">
        <div className="flex items-center gap-1 rounded-md border bg-background/95 p-1 shadow-md backdrop-blur">
          <button
            type="button"
            onClick={() => setBaseMap("satellite")}
            className={`inline-flex items-center gap-1.5 rounded-xs px-2.5 py-1 text-xs font-medium transition-colors ${
              baseMap === "satellite"
                ? "bg-ink text-ink-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Satellite className="h-3.5 w-3.5" />
            Satellite
          </button>
          <button
            type="button"
            onClick={() => setBaseMap("osm")}
            className={`inline-flex items-center gap-1.5 rounded-xs px-2.5 py-1 text-xs font-medium transition-colors ${
              baseMap === "osm"
                ? "bg-ink text-ink-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            OSM
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowOverlayMenu((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background/95 px-2.5 py-1.5 text-xs font-medium shadow-md backdrop-blur hover:bg-muted"
            aria-expanded={showOverlayMenu}
          >
            <Layers className="h-3.5 w-3.5" />
            Layers
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background/95 px-2.5 py-1.5 text-xs font-medium shadow-md backdrop-blur hover:bg-muted disabled:opacity-60"
            title="Locate me using GPS"
          >
            <LocateFixed
              className={`h-3.5 w-3.5 text-blue-600 ${locating ? "animate-spin" : ""}`}
            />
            {locating ? "Locating…" : "Locate me"}
          </button>
        </div>

        {showOverlayMenu && (
          <div className="w-44 space-y-1.5 rounded-md border bg-background/95 p-3 text-xs shadow-lg backdrop-blur">
            <p className="eyebrow text-muted-foreground">Campus Overlays</p>
            {(
              [
                ["boundary", "Campus boundary"],
                ["sector", "Sectors (A–H)"],
                ["building", "Buildings & labels"],
                ["path", "Paths & roads"],
                ["green", "Green, sports, parking"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={visibleLayers[key]}
                  onChange={() => setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        )}

        {locateMsg && (
          <div className="max-w-xs rounded-md border bg-background/95 px-3 py-2 text-[11px] text-destructive shadow-md">
            {locateMsg}
          </div>
        )}
      </div>

      {/* Bottom-Left Active Layer Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] max-w-xs space-y-1 rounded-md border bg-background/92 p-2.5 text-[11px] shadow-sm backdrop-blur-xs">
        <span className="flex items-center gap-1.5 font-bold text-foreground">
          <Compass className="h-3.5 w-3.5 text-primary" />
          Active Layer: {layer.toUpperCase()}
        </span>
        {layer === "cooling" && (
          <p className="text-cyan-700 dark:text-cyan-400">
            Dashed circles show canopy thermal shadow (-1.5°C to -4.2°C ambient reduction).
          </p>
        )}
        {layer === "hazard" && (
          <p className="font-medium text-critical">
            Red rings mark trees with Hazard Risk Index ≥ 50 requiring arborist audit.
          </p>
        )}
        {layer === "biodiversity" && (
          <p className="text-emerald-700 dark:text-emerald-400">
            Green zones show Shannon-Wiener diversity index (H&apos;) per PostGIS campus zone.
          </p>
        )}
        {layer === "health" && (
          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-healthy" /> Healthy
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-watch" /> Watch
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-stressed" /> Stressed
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-critical" /> Critical
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
