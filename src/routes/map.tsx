import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { PageHead } from "@/components/SiteNav";
import { HealthBadge } from "@/components/HealthBadge";
import { EcosystemCalculatorModal } from "@/components/EcosystemCalculatorModal";
import { NativePlantingAdvisorModal } from "@/components/NativePlantingAdvisorModal";
import { PhenologyModal } from "@/components/PhenologyModal";
import { useTrees } from "@/lib/use-trees";
import { estimateCarbon, hazardIndex, latest, speciesInfo, type HealthCategory } from "@/lib/trees";
import { calculateZoneBiodiversity } from "@/lib/biodiversity";
import {
  fetchCampusFeatures,
  fetchCampusMeta,
  sectorColor,
  type CampusFeatureCollection,
  type CampusMeta,
} from "@/lib/campus";
import { requireAuthBeforeLoad } from "@/lib/route-guards";
import { Trees, Sprout, Download } from "lucide-react";

const CampusLeafletMap = lazy(() => import("@/components/CampusLeafletMap"));

export const Route = createFileRoute("/map")({
  beforeLoad: requireAuthBeforeLoad,
  head: () => ({
    meta: [
      { title: "Campus Map & Carbon Bank — Leafora" },
      {
        name: "description",
        content:
          "Every geo-tagged campus tree with health status, hazard risk flags, cooling microclimate footprints, and the campus carbon bank.",
      },
      { property: "og:title", content: "Campus tree map — Leafora" },
      {
        property: "og:description",
        content: "Geo-tagged trees, health categories, heat-island cooling, and carbon storage.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MapPage,
});

const CATS: HealthCategory[] = ["Healthy", "Watch", "Stressed", "Critical"];

function MapPage() {
  const { trees, error: treesError, reload } = useTrees();
  const [filter, setFilter] = useState<HealthCategory[]>(CATS);
  const [selectedSector, setSelectedSector] = useState<string | null>(null);
  const [layer, setLayer] = useState<"health" | "hazard" | "cooling" | "biodiversity">("health");
  const [sel, setSel] = useState<string | null>(null);
  const [campusFeatures, setCampusFeatures] = useState<CampusFeatureCollection | null>(null);
  const [campusMeta, setCampusMeta] = useState<CampusMeta | null>(null);

  useEffect(() => {
    void Promise.all([fetchCampusFeatures(), fetchCampusMeta()]).then(([fc, meta]) => {
      setCampusFeatures(fc);
      setCampusMeta(meta);
    });
  }, []);

  // Modals state
  const [isEcoModalOpen, setIsEcoModalOpen] = useState(false);
  const [isNativeModalOpen, setIsNativeModalOpen] = useState(false);
  const [isPhenoModalOpen, setIsPhenoModalOpen] = useState(false);

  const activeTrees = trees ?? [];

  const sectorNames = Array.from(
    new Set([
      ...(campusFeatures?.features ?? [])
        .filter((f) => f.properties.layer === "sector" && typeof f.properties.name === "string")
        .map((f) => f.properties.name!.trim()),
      ...activeTrees.map((t) => t.zone),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const list = activeTrees.filter(
    (t) =>
      filter.includes(latest(t).category) && (selectedSector === null || t.zone === selectedSector),
  );
  const selected = activeTrees.find((t) => t.id === sel);

  const treesBySector = sectorNames
    .map((sec) => ({
      sector: sec,
      trees: list.filter((t) => t.zone === sec),
    }))
    .filter((g) => g.trees.length > 0);

  // Aggregated Campus Ecosystem Bank
  const totalCo2Kg = activeTrees.reduce((acc, t) => {
    const s = latest(t);
    const sp = speciesInfo(t.species);
    return acc + estimateCarbon(s.girthCm, s.heightM, sp.woodDensity).co2Kg;
  }, 0);

  const totalO2Kg = activeTrees.reduce((acc, t) => {
    const s = latest(t);
    const sp = speciesInfo(t.species);
    return acc + estimateCarbon(s.girthCm, s.heightM, sp.woodDensity).annualO2Kg;
  }, 0);

  const totalRainwaterL = activeTrees.reduce((acc, t) => {
    const s = latest(t);
    const sp = speciesInfo(t.species);
    return acc + estimateCarbon(s.girthCm, s.heightM, sp.woodDensity).rainwaterL;
  }, 0);

  const flaggedCount = activeTrees.filter((t) => hazardIndex(latest(t)) >= 50).length;
  const nativeCount = activeTrees.filter((t) => speciesInfo(t.species).native).length;
  const zoneBiodiversity = calculateZoneBiodiversity(activeTrees);

  function exportCsv() {
    const rows = [
      [
        "id",
        "species",
        "scientific",
        "kannada",
        "zone",
        "lat",
        "lng",
        "score",
        "category",
        "girth_cm",
        "height_m",
        "co2e_kg",
        "hazard_index",
      ],
      ...activeTrees.map((t) => {
        const s = latest(t);
        const sp = speciesInfo(t.species);
        const c = estimateCarbon(s.girthCm, s.heightM, sp.woodDensity);
        return [
          t.id,
          t.species,
          sp.scientific,
          sp.kannadaName || "",
          t.zone,
          t.lat.toFixed(5),
          t.lng.toFixed(5),
          s.score,
          s.category,
          s.girthCm,
          s.heightM,
          c.co2Kg.toFixed(1),
          hazardIndex(s),
        ];
      }),
    ];
    const url = URL.createObjectURL(
      new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `bmsit-tree-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportGeoJson() {
    const geojson = {
      type: "FeatureCollection",
      features: activeTrees.map((t) => {
        const s = latest(t);
        const sp = speciesInfo(t.species);
        const c = estimateCarbon(s.girthCm, s.heightM, sp.woodDensity);
        return {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [t.lng, t.lat],
          },
          properties: {
            id: t.id,
            species: t.species,
            zone: t.zone,
            healthScore: s.score,
            category: s.category,
            girthCm: s.girthCm,
            heightM: s.heightM,
            co2eKg: c.co2Kg,
            hazardIndex: hazardIndex(s),
          },
        };
      }),
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(geojson, null, 2)], { type: "application/geo+json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `bmsit-trees-${new Date().toISOString().slice(0, 10)}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <PageHead
        eyebrow="Live campus map"
        title="The campus, tree by tree."
        intro="Explore geo-tagged canopy assets across BMSIT Yelahanka. Toggle between Health Screening, Hazard Risk Index, Heat-Island Microclimate Cooling, and Zone Biodiversity layers."
      />

      <div className="sheet">
        <div className="shell">
          {treesError && (
            <div
              role="alert"
              className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              <span>{treesError}</span>
              <button
                type="button"
                onClick={() => void reload()}
                className="press rounded-full border border-destructive/40 px-3.5 py-1 text-xs font-medium"
              >
                Retry
              </button>
            </div>
          )}
          {/* Campus Carbon Bank & Green Infrastructure KPI Strip */}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-b pb-10 sm:grid-cols-3 lg:grid-cols-6">
            <div className="min-w-0">
              <dt className="eyebrow text-muted-foreground">Campus Trees</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold">
                {activeTrees.length}
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">100% Geo-tagged</p>
            </div>
            <div className="min-w-0">
              <dt className="eyebrow text-muted-foreground">Carbon Bank</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold text-healthy">
                {(totalCo2Kg / 1000).toFixed(1)} <span className="text-xl font-normal">t</span>
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">Metric tonnes CO₂e</p>
            </div>
            <div className="min-w-0">
              <dt className="eyebrow text-muted-foreground">Annual Oxygen</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold text-copper">
                {(totalO2Kg / 1000).toFixed(1)} <span className="text-xl font-normal">t</span>
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">
                Supports {Math.round(totalO2Kg / 260)} people
              </p>
            </div>
            <div className="min-w-0">
              <dt className="eyebrow text-muted-foreground">Rain Runoff Kept</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold text-copper">
                {(totalRainwaterL / 1000).toFixed(0)}{" "}
                <span className="text-xl font-normal">kL</span>
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">Interception / year</p>
            </div>
            <div className="min-w-0">
              <dt className="eyebrow text-critical">Flagged for Review</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold text-critical">
                {flaggedCount}
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">Hazard Risk ≥ 50</p>
            </div>
            <div className="min-w-0">
              <dt className="eyebrow text-muted-foreground">Native Ratio</dt>
              <dd className="mt-1.5 font-display text-5xl leading-none font-bold text-primary">
                {activeTrees.length > 0 ? Math.round((nativeCount / activeTrees.length) * 100) : 0}%
              </dd>
              <p className="mt-1 text-sm text-muted-foreground">
                {nativeCount} of {activeTrees.length} native
              </p>
            </div>
          </dl>

          {/* Layer Filters & Action Controls */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {/* Category filter pills */}
              {CATS.map((c) => {
                const on = filter.includes(c);
                return (
                  <button
                    key={c}
                    aria-pressed={on}
                    onClick={() => setFilter(on ? filter.filter((x) => x !== c) : [...filter, c])}
                    className={`rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
                      on
                        ? "border-ink bg-ink text-ink-foreground shadow-xs"
                        : "opacity-60 hover:opacity-100"
                    }`}
                  >
                    {c}
                  </button>
                );
              })}

              <span className="mx-2 hidden h-5 w-px bg-border sm:block" />

              {/* Map thematic layers */}
              {(
                [
                  ["health", "Health Status"],
                  ["hazard", "Hazard Risk Index"],
                  ["cooling", "Heat-Island Cooling"],
                  ["biodiversity", "Biodiversity Hotspots"],
                ] as const
              ).map(([l, name]) => (
                <button
                  key={l}
                  aria-pressed={layer === l}
                  onClick={() => setLayer(l)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    layer === l
                      ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                      : "border hover:border-foreground/60"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setIsNativeModalOpen(true)}
                className="flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Sprout className="h-3.5 w-3.5 text-emerald-600" />
                Native Advisor
              </button>
              <button
                onClick={() => setIsEcoModalOpen(true)}
                className="flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Trees className="h-3.5 w-3.5 text-primary" />
                Eco Calculator
              </button>
              <button
                onClick={exportCsv}
                className="flex items-center gap-1.5 rounded-sm bg-ink px-3 py-1.5 text-xs font-medium text-ink-foreground hover:bg-primary transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                onClick={exportGeoJson}
                className="rounded-sm border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                title="Export GeoJSON for GIS / QGIS"
              >
                GeoJSON
              </button>
            </div>
          </div>

          {/* Sector Filter Pills */}
          {sectorNames.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
              <span className="eyebrow mr-1 text-muted-foreground">Sectors</span>
              <button
                type="button"
                aria-pressed={selectedSector === null}
                onClick={() => setSelectedSector(null)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  selectedSector === null
                    ? "border-ink bg-ink text-ink-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                All ({activeTrees.filter((t) => filter.includes(latest(t).category)).length})
              </button>
              {sectorNames.map((sec, idx) => {
                const count = activeTrees.filter(
                  (t) => t.zone === sec && filter.includes(latest(t).category),
                ).length;
                const on = selectedSector === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelectedSector(on ? null : sec)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      on
                        ? "border-ink bg-ink text-ink-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: sectorColor(sec, idx) }}
                    />
                    {sec}
                    <span className="font-mono text-[10px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Map Container & Sidebar */}
          <div className="mt-6 grid gap-8 lg:grid-cols-12">
            {/* Interactive Leaflet Campus Map (Client-only) */}
            <div className="lg:col-span-8">
              <ClientOnly
                fallback={
                  <div className="grid h-[540px] place-items-center rounded-lg border bg-card font-mono text-xs text-muted-foreground md:h-[640px]">
                    Loading BMSIT&amp;M satellite campus map…
                  </div>
                }
              >
                <Suspense
                  fallback={
                    <div className="grid h-[540px] place-items-center rounded-lg border bg-card font-mono text-xs text-muted-foreground md:h-[640px]">
                      Loading BMSIT&amp;M satellite campus map…
                    </div>
                  }
                >
                  <CampusLeafletMap
                    trees={list}
                    allTrees={activeTrees}
                    campusFeatures={campusFeatures}
                    campusMeta={campusMeta}
                    layer={layer}
                    selectedId={sel}
                    onSelectTree={setSel}
                    activeSector={selectedSector}
                    onSelectSector={setSelectedSector}
                    zoneBiodiversity={zoneBiodiversity}
                  />
                </Suspense>
              </ClientOnly>
            </div>

            {/* Sidebar: Tree Details & Inventory List */}
            <aside className="lg:col-span-4 space-y-6">
              {selected ? (
                <div className="rounded-md border bg-card p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="eyebrow text-muted-foreground">
                      {selected.id} · {selected.zone}
                    </span>
                    <HealthBadge cat={latest(selected).category} score={latest(selected).score} />
                  </div>

                  <div>
                    <h2 className="text-3xl font-display">{selected.species}</h2>
                    <p className="font-serif italic text-xs text-muted-foreground">
                      {speciesInfo(selected.species).scientific}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-y py-3 text-xs font-mono">
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase">
                        Carbon Stored
                      </span>
                      <span className="font-bold text-foreground">
                        {estimateCarbon(
                          latest(selected).girthCm,
                          latest(selected).heightM,
                          speciesInfo(selected.species).woodDensity,
                        ).co2Kg.toFixed(0)}{" "}
                        kg CO₂e
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10px] uppercase">
                        Hazard Index
                      </span>
                      <span
                        className={`font-bold ${hazardIndex(latest(selected)) >= 50 ? "text-critical" : "text-foreground"}`}
                      >
                        {hazardIndex(latest(selected))} / 100
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to="/trees/$id"
                      params={{ id: selected.id }}
                      className="w-full rounded-sm bg-ink px-4 py-2.5 text-center text-xs font-semibold text-ink-foreground hover:bg-primary transition-colors"
                    >
                      Open Full Tree Health Record & Timeline
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                  Click any tree marker on the campus map to view species details, pathology
                  screening, and carbon footprint.
                </div>
              )}

              {/* Zone Biodiversity Breakdown */}
              {layer === "biodiversity" && (
                <div className="rounded-md border bg-card p-5 space-y-3">
                  <span className="eyebrow text-muted-foreground">Zone Biodiversity Ratings</span>
                  <div className="space-y-2 text-xs">
                    {zoneBiodiversity.map((z) => (
                      <div
                        key={z.zone}
                        className="flex items-center justify-between border-b pb-1.5"
                      >
                        <div>
                          <span className="font-semibold">{z.zone}</span>
                          <span className="text-muted-foreground block text-[10px]">
                            {z.speciesCount} species · {z.nativePercentage}% Native
                          </span>
                        </div>
                        <div className="text-right font-mono">
                          <span className="font-bold text-healthy">H&apos; {z.shannonIndex}</span>
                          <span className="text-[10px] text-muted-foreground block">Shannon</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Filtered Trees List Grouped by Sector */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-muted-foreground">
                    {selectedSector ? `${selectedSector} Inventory` : "Campus Inventory by Sector"}{" "}
                    ({list.length} Trees)
                  </span>
                  {selectedSector && (
                    <button
                      type="button"
                      onClick={() => setSelectedSector(null)}
                      className="text-[11px] font-medium text-primary underline underline-offset-2"
                    >
                      Show all
                    </button>
                  )}
                </div>
                <div className="max-h-96 space-y-3 overflow-y-auto pr-0.5">
                  {treesBySector.length === 0 ? (
                    <div className="rounded-md border border-dashed bg-card p-5 text-center text-xs text-muted-foreground">
                      No trees match the selected sector and health filters.
                    </div>
                  ) : (
                    treesBySector.map((group) => (
                      <div key={group.sector} className="overflow-hidden rounded-md border bg-card">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSector(selectedSector === group.sector ? null : group.sector)
                          }
                          className="flex w-full items-center justify-between border-b bg-muted/40 px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-foreground hover:bg-muted/70"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: sectorColor(group.sector) }}
                            />
                            {group.sector}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {group.trees.length} {group.trees.length === 1 ? "tree" : "trees"}
                          </span>
                        </button>
                        <ul className="divide-y">
                          {group.trees.map((t) => (
                            <li key={t.id}>
                              <button
                                onClick={() => setSel(t.id)}
                                className={`flex w-full items-center justify-between p-3 text-left transition-colors hover:bg-muted ${
                                  sel === t.id ? "bg-primary/10" : ""
                                }`}
                              >
                                <div>
                                  <span className="text-xs font-medium text-foreground">
                                    {t.species}
                                  </span>
                                  <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                                    {t.id}
                                  </span>
                                </div>
                                <HealthBadge cat={latest(t).category} score={latest(t).score} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
      {/* Reusable Modals */}
      <EcosystemCalculatorModal isOpen={isEcoModalOpen} onClose={() => setIsEcoModalOpen(false)} />
      <NativePlantingAdvisorModal
        isOpen={isNativeModalOpen}
        onClose={() => setIsNativeModalOpen(false)}
      />
      <PhenologyModal isOpen={isPhenoModalOpen} onClose={() => setIsPhenoModalOpen(false)} />
    </div>
  );
}
