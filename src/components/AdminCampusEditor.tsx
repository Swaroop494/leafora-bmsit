import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";

import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoJsonObject } from "geojson";
import { Map as MapIcon, RotateCcw, Satellite, Save, Trash2 } from "lucide-react";
import {
  fetchCampusFeatures,
  resetCampusFeatures,
  saveCampusFeatures,
  type CampusFeature,
  type CampusFeatureCollection,
  type CampusFeatureKind,
  type CampusLayer,
} from "@/lib/campus";

interface EditableMeta {
  uid: string;
  kind: CampusFeatureKind;
  layer: CampusLayer;
  name: string;
  source: "osm" | "manual";
}

interface LayerWithMeta extends L.Layer {
  _leaforaMeta?: EditableMeta;
  toGeoJSON?: () => {
    type: "Feature";
    geometry: CampusFeature["geometry"];
    properties: Record<string, unknown>;
  };
  setStyle?: (style: L.PathOptions) => void;
}

const ESRI_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

function styleForKind(
  kind: CampusFeatureKind,
  layer: CampusLayer,
  selected: boolean,
): L.PathOptions {
  if (selected) {
    return { color: "#f97316", weight: 3.5, fillColor: "#f97316", fillOpacity: 0.3 };
  }
  if (kind === "boundary") {
    return {
      color: "#bef264",
      weight: 2.5,
      dashArray: "8 6",
      fillColor: "#10b981",
      fillOpacity: 0.06,
    };
  }
  if (kind === "building") {
    return { color: "#ffffff", weight: 1.8, fillColor: "#0f172a", fillOpacity: 0.35 };
  }
  if (kind === "path") {
    return { color: "#fde68a", weight: 2.5 };
  }
  if (layer === "sector") {
    return {
      color: "#a3e635",
      weight: 2,
      dashArray: "6 4",
      fillColor: "#84cc16",
      fillOpacity: 0.12,
    };
  }
  if (layer === "sports") {
    return { color: "#38bdf8", weight: 1.8, fillColor: "#0284c7", fillOpacity: 0.2 };
  }
  if (layer === "parking") {
    return { color: "#94a3b8", weight: 1.5, fillColor: "#64748b", fillOpacity: 0.25 };
  }
  return { color: "#22c55e", weight: 1.8, fillColor: "#16a34a", fillOpacity: 0.22 };
}

export default function AdminCampusEditor() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupRef = useRef<L.FeatureGroup | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const selectedLayerRef = useRef<LayerWithMeta | null>(null);

  const [baseMap, setBaseMap] = useState<"satellite" | "osm">("satellite");
  const [drawKind, setDrawKind] = useState<CampusFeatureKind>("building");
  const drawKindRef = useRef<CampusFeatureKind>("building");
  drawKindRef.current = drawKind;

  const [selected, setSelected] = useState<EditableMeta | null>(null);
  const [featureCount, setFeatureCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const restyleAll = useCallback((selectedUid: string | null) => {
    const fg = groupRef.current;
    if (!fg) return;
    fg.eachLayer((l) => {
      const lm = l as LayerWithMeta;
      if (!lm._leaforaMeta || !lm.setStyle) return;
      lm.setStyle(
        styleForKind(
          lm._leaforaMeta.kind,
          lm._leaforaMeta.layer,
          lm._leaforaMeta.uid === selectedUid,
        ),
      );
    });
  }, []);

  const bindLayer = useCallback(
    (layer: LayerWithMeta, meta: EditableMeta) => {
      layer._leaforaMeta = meta;
      if (layer.setStyle) {
        layer.setStyle(styleForKind(meta.kind, meta.layer, false));
      }
      layer.on("click", (ev: L.LeafletEvent) => {
        L.DomEvent.stopPropagation(ev);
        selectedLayerRef.current = layer;
        setSelected({ ...layer._leaforaMeta! });
        restyleAll(layer._leaforaMeta!.uid);
      });
    },
    [restyleAll],
  );

  const loadFeaturesIntoMap = useCallback(
    (fc: CampusFeatureCollection) => {
      const fg = groupRef.current;
      const map = mapRef.current;
      if (!fg || !map) return;

      fg.clearLayers();
      selectedLayerRef.current = null;
      setSelected(null);

      let idx = 0;
      for (const feat of fc.features) {
        const gj = L.geoJSON(feat as unknown as GeoJsonObject);
        const rawKind = String(feat.properties.kind ?? feat.properties.layer ?? "zone");
        const kind: CampusFeatureKind =
          rawKind === "boundary" || rawKind === "building" || rawKind === "path" ? rawKind : "zone";
        const rawLayer = String(feat.properties.layer ?? kind) as CampusLayer;
        const name = typeof feat.properties.name === "string" ? feat.properties.name : "";
        const source = feat.properties.source === "manual" ? "manual" : "osm";

        gj.eachLayer((sub) => {
          const lm = sub as LayerWithMeta;
          const uid = feat.id ?? `feat-${Date.now()}-${idx++}`;
          bindLayer(lm, { uid, kind, layer: rawLayer, name, source });
          fg.addLayer(lm);
        });
      }

      setFeatureCount(fg.getLayers().length);
      const b = fg.getBounds();
      if (b.isValid()) {
        map.fitBounds(b, { padding: [24, 24], maxZoom: 18 });
      }
    },
    [bindLayer],
  );

  // Initialize Leaflet + Geoman once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [13.1337, 77.5682],
      zoom: 17,
      minZoom: 15,
      maxZoom: 20,
    });
    mapRef.current = map;

    const tile = L.tileLayer(ESRI_URL, {
      maxZoom: 20,
      maxNativeZoom: 19,
      attribution: "Tiles &copy; Esri | Campus data &copy; OpenStreetMap contributors (ODbL)",
    }).addTo(map);
    baseTileRef.current = tile;

    const fg = new L.FeatureGroup().addTo(map);
    groupRef.current = fg;

    map.pm.addControls({
      position: "topleft",
      drawMarker: false,
      drawCircleMarker: false,
      drawCircle: false,
      drawText: false,
      drawPolygon: true,
      drawRectangle: true,
      drawPolyline: true,
      editMode: true,
      dragMode: true,
      cutPolygon: true,
      removalMode: true,
      rotateMode: false,
    });

    map.pm.setGlobalOptions({
      layerGroup: fg,
      snappable: true,
      snapDistance: 12,
    });

    map.on("pm:create", (e) => {
      const lm = e.layer as LayerWithMeta;
      const shape = e.shape;
      const kind: CampusFeatureKind =
        shape === "Line"
          ? "path"
          : drawKindRef.current === "path"
            ? "building"
            : drawKindRef.current;
      const layer: CampusLayer = kind === "zone" ? "green" : kind;
      const meta: EditableMeta = {
        uid: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        layer,
        name: "",
        source: "manual",
      };
      bindLayer(lm, meta);
      selectedLayerRef.current = lm;
      setSelected({ ...meta });
      restyleAll(meta.uid);
      setFeatureCount(fg.getLayers().length);
    });

    map.on("pm:remove", (e) => {
      const removed = e.layer as LayerWithMeta;
      if (selectedLayerRef.current === removed) {
        selectedLayerRef.current = null;
        setSelected(null);
      }
      setFeatureCount(fg.getLayers().length);
    });

    map.on("click", () => {
      selectedLayerRef.current = null;
      setSelected(null);
      restyleAll(null);
    });

    void fetchCampusFeatures().then(loadFeaturesIntoMap);

    return () => {
      map.remove();
      mapRef.current = null;
      groupRef.current = null;
      baseTileRef.current = null;
    };
  }, [bindLayer, loadFeaturesIntoMap, restyleAll]);

  // Swap base tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) {
      map.removeLayer(baseTileRef.current);
    }
    const tile = L.tileLayer(baseMap === "satellite" ? ESRI_URL : OSM_URL, {
      maxZoom: 20,
      maxNativeZoom: 19,
      attribution:
        baseMap === "satellite"
          ? "Tiles &copy; Esri | Campus data &copy; OpenStreetMap contributors (ODbL)"
          : "&copy; OpenStreetMap contributors (ODbL)",
    }).addTo(map);
    tile.bringToBack();
    baseTileRef.current = tile;
  }, [baseMap]);

  function updateSelectedMeta(patch: Partial<EditableMeta>) {
    const layer = selectedLayerRef.current;
    if (!layer || !layer._leaforaMeta) return;
    const next: EditableMeta = {
      ...layer._leaforaMeta,
      ...patch,
      source: "manual",
    };
    if (patch.kind) {
      next.layer = patch.kind === "zone" ? "green" : patch.kind;
    }
    layer._leaforaMeta = next;
    setSelected({ ...next });
    restyleAll(next.uid);
  }

  function deleteSelectedFeature() {
    const fg = groupRef.current;
    const layer = selectedLayerRef.current;
    if (!fg || !layer) return;
    fg.removeLayer(layer);
    selectedLayerRef.current = null;
    setSelected(null);
    setFeatureCount(fg.getLayers().length);
  }

  async function handleSave() {
    const fg = groupRef.current;
    if (!fg) return;
    setSaving(true);
    setStatusMsg(null);

    try {
      const features: CampusFeature[] = [];
      fg.eachLayer((l) => {
        const lm = l as LayerWithMeta;
        if (!lm.toGeoJSON) return;
        const gj = lm.toGeoJSON();
        const meta = lm._leaforaMeta ?? {
          uid: `manual-${features.length}`,
          kind: "building" as CampusFeatureKind,
          layer: "building" as CampusLayer,
          name: "",
          source: "manual" as const,
        };
        features.push({
          type: "Feature",
          id: meta.uid,
          geometry: gj.geometry,
          properties: {
            kind: meta.kind,
            layer: meta.layer,
            name: meta.name.trim() || null,
            source: "manual",
          },
        });
      });

      const saved = await saveCampusFeatures({
        type: "FeatureCollection",
        features,
      });
      loadFeaturesIntoMap(saved);
      setStatusMsg({
        tone: "ok",
        text: `Saved ${saved.features.length} campus features to PostGIS (tree zones updated).`,
      });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save campus features.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetToOsm() {
    if (
      !window.confirm(
        "Reset all manual campus edits back to the OpenStreetMap data from public/data/campus.geojson?",
      )
    ) {
      return;
    }
    setResetting(true);
    setStatusMsg(null);
    try {
      const restored = await resetCampusFeatures();
      loadFeaturesIntoMap(restored);
      setStatusMsg({
        tone: "ok",
        text: `Restored ${restored.features.length} features from OpenStreetMap data.`,
      });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to reset to OSM data.",
      });
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="eyebrow text-muted-foreground">New shape type:</span>
          {(
            [
              ["building", "Building"],
              ["boundary", "Campus Boundary"],
              ["zone", "Zone / Lawn"],
              ["path", "Path"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setDrawKind(k)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                drawKind === k
                  ? "border-ink bg-ink text-ink-foreground"
                  : "hover:border-foreground/50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setBaseMap("satellite")}
              className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 text-xs font-medium ${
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
              className={`inline-flex items-center gap-1 rounded-xs px-2.5 py-1 text-xs font-medium ${
                baseMap === "osm"
                  ? "bg-ink text-ink-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              OSM
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetToOsm}
            disabled={resetting || saving}
            className="inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? "Resetting…" : "Reset to OSM data"}
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || resetting}
            className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-95 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : `Save to Database (${featureCount})`}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`rounded-md border px-4 py-3 text-xs font-medium ${
            statusMsg.tone === "ok"
              ? "border-healthy/40 bg-healthy/10 text-foreground"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Map + Feature Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-md border bg-card shadow-sm lg:col-span-8">
          <div ref={containerRef} className="h-[580px] w-full" />
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-md border bg-card p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <span className="eyebrow text-primary">Feature Inspector</span>
              <span className="font-mono text-xs text-muted-foreground">
                {featureCount} features
              </span>
            </div>

            {selected ? (
              <div className="space-y-4">
                <label className="block">
                  <span className="eyebrow text-muted-foreground">Name</span>
                  <input
                    type="text"
                    value={selected.name}
                    placeholder="e.g. Academic Block C, Library Lawn"
                    onChange={(e) => updateSelectedMeta({ name: e.target.value })}
                    className="mt-1.5 w-full rounded-sm border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="eyebrow text-muted-foreground">Kind</span>
                  <select
                    value={selected.kind}
                    onChange={(e) =>
                      updateSelectedMeta({ kind: e.target.value as CampusFeatureKind })
                    }
                    className="mt-1.5 w-full rounded-sm border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="building">Building</option>
                    <option value="boundary">Campus Boundary</option>
                    <option value="zone">Zone / Green Area</option>
                    <option value="path">Path / Road</option>
                  </select>
                </label>

                {selected.kind === "zone" && (
                  <label className="block">
                    <span className="eyebrow text-muted-foreground">Sub-layer</span>
                    <select
                      value={selected.layer}
                      onChange={(e) => updateSelectedMeta({ layer: e.target.value as CampusLayer })}
                      className="mt-1.5 w-full rounded-sm border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="sector">Campus Sector (A, B, C…)</option>
                      <option value="green">Green / Lawn</option>
                      <option value="sports">Sports Pitch</option>
                      <option value="parking">Parking</option>
                      <option value="zone">Named Campus Zone</option>
                    </select>
                  </label>
                )}

                <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>
                    Source: <strong className="font-mono uppercase">{selected.source}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={deleteSelectedFeature}
                    className="inline-flex items-center gap-1 rounded-xs border border-destructive/40 px-2.5 py-1 text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Use the drawing tools on the top-left of the map to add a missing building, edit
                vertices, or draw campus zones. Click any shape on the map to give it a name and
                category, then click <strong>Save to Database</strong>.
              </p>
            )}
          </div>

          <div className="rounded-md border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground space-y-1.5">
            <p className="eyebrow text-foreground">How overrides work</p>
            <p>
              Saved geometries are stored in PostGIS <code>campus_features</code> with{" "}
              <code>source = manual</code> and immediately replace the OSM baseline on{" "}
              <code>/map</code>. Tree zones are automatically recalculated from the nearest named
              building or zone.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
