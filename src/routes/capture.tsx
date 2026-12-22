import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/SiteNav";
import { TreePhotoCapture } from "@/components/TreePhotoCapture";
import { HealthBadge } from "@/components/HealthBadge";
import { LeafHeatmap } from "@/components/LeafHeatmap";
import { LeafSegmentationView } from "@/components/LeafSegmentationView";
import { TreeReceipt } from "@/components/TreeReceipt";
import { VoiceNoteRecorder } from "@/components/VoiceNoteRecorder";
import {
  CAPTURE_INPUTS,
  HEALTH_WEIGHTS,
  SPECIES,
  SYMPTOMS,
  ZONES,
  createTreeOnApi,
  makeScan,
  speciesInfo,
  uploadScanPhotos,
  type PhotoKey,
  type SymptomKey,
  type Tree,
} from "@/lib/trees";
import {
  compressImageFile,
  isSupportedImageFile,
  SAMPLE_PHOTOS,
  screenTreeHealthFromPhotos,
} from "@/lib/image-health";
import { fetchCampusMeta, type CampusMeta } from "@/lib/campus";
import { requireAuthBeforeLoad } from "@/lib/route-guards";
import { useAuth } from "@/lib/auth-context";
import { analyzeLeafOnApi, toScanAnalysis, type LeafAnalysis } from "@/lib/leaf-ai";
import type { DiseaseDetectionResult } from "@/lib/disease-detection";
import { calculateEcosystemBenefits } from "@/lib/ecosystem-calculator";
import { TRANSLATIONS, getCurrentLanguage, type LanguageCode } from "@/lib/i18n";
import { Eye, ShieldAlert, Sparkles, Volume2 } from "lucide-react";

export const Route = createFileRoute("/capture")({
  beforeLoad: requireAuthBeforeLoad,
  head: () => ({
    meta: [
      { title: "Capture a Tree — Leafora AI Screening" },
      {
        name: "description",
        content:
          "Seven guided inputs: leaf, bark, crown, flower, girth, height and GPS to identify the species and screen the tree's health.",
      },
      { property: "og:title", content: "Capture a tree — Leafora" },
      {
        property: "og:description",
        content: "Explainable AI species identification, disease screening, and carbon estimates.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Capture,
});

type Photos = Partial<Record<PhotoKey, string>>;
type PhotoBlobs = Partial<Record<PhotoKey, Blob>>;

function Capture() {
  const navigate = useNavigate();
  const [photos, setPhotos] = useState<Photos>({});
  const [photoBlobs, setPhotoBlobs] = useState<PhotoBlobs>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [girth, setGirth] = useState("165");
  const [height, setHeight] = useState("11");
  const [symptoms, setSymptoms] = useState<SymptomKey[]>([]);
  const [zone, setZone] = useState(ZONES[0]!);
  const [campusMeta, setCampusMeta] = useState<CampusMeta | null>(null);
  const [gps, setGps] = useState<{
    lat: number;
    lng: number;
    accuracy?: number | undefined;
    src: string;
  } | null>(null);
  const [stamp, setStamp] = useState("");
  const [voiceNoteUrl, setVoiceNoteUrl] = useState<string | undefined>();
  const [fieldRemarks, setFieldRemarks] = useState("");

  // `leaf` is the model's reading of the leaf photos; `screening` adds bark, crown and symptoms.
  const [leaf, setLeaf] = useState<LeafAnalysis | null>(null);
  const [screening, setScreening] = useState<DiseaseDetectionResult | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const runId = useRef(0);
  const [species, setSpecies] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<Tree | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"health" | "leaf" | "heatmap">("health");

  // Multilingual state
  const [lang, setLang] = useState<LanguageCode>("en");
  useEffect(() => {
    setLang(getCurrentLanguage());
    const handler = () => setLang(getCurrentLanguage());
    window.addEventListener("leafora:lang-update", handler);
    return () => window.removeEventListener("leafora:lang-update", handler);
  }, []);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    setStamp(new Date().toLocaleString());
    void fetchCampusMeta().then((meta) => {
      setCampusMeta(meta);
      if (meta.zones.length > 0) setZone(meta.zones[0]!);
      locate(meta);
    });
  }, []);

  function locate(meta: CampusMeta | null = campusMeta) {
    const b = meta?.bounds;
    const fallback = () => {
      if (meta?.center) {
        setGps({
          lat: meta.center[0],
          lng: meta.center[1],
          src: "campus center (derived from OSM boundary)",
        });
      } else {
        setGps({
          lat: 13.13374,
          lng: 77.56817,
          src: "campus center fallback",
        });
      }
    };

    if (!navigator.geolocation) return fallback();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude: lat, longitude: lng, accuracy } = p.coords;
        const inside =
          !b || (lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng);
        if (inside) {
          setGps({ lat, lng, accuracy, src: "device GPS" });
        } else {
          fallback();
        }
      },
      fallback,
      { timeout: 5000, enableHighAccuracy: true },
    );
  }

  const required = CAPTURE_INPUTS.filter((i) => i.required);
  const missing = required.filter((i) => !photos[i.key]);
  const nextRequired = missing[0];
  const g = Number(girth),
    h = Number(height);
  const measuresOk = g > 0 && g < 2000 && h > 0 && h < 80;
  const canAnalyse = missing.length === 0 && measuresOk && gps;

  const chosenSpecies = species.trim();
  const listed = SPECIES.some((sp) => sp.name === species);

  // Carbon and Ecosystem Allometry
  const eco = calculateEcosystemBenefits(g, h, speciesInfo(chosenSpecies).woodDensity);

  /** Discard results that no longer match the inputs, including any still in flight. */
  function invalidate(leafChanged: boolean) {
    runId.current += 1;
    setAnalysing(false);
    setScreening(null);
    setModelError(null);
    if (leafChanged) {
      setActiveTab("health");
      setLeaf(null);
      setSpecies("");
    }
  }

  async function onFile(key: PhotoKey, f: File | undefined) {
    if (!f) return;
    setPhotoError(null);
    if (!isSupportedImageFile(f)) {
      setPhotoError("Please upload a tree photo (JPEG, PNG, WebP, or HEIC).");
      return;
    }
    if (f.size > 12 * 1024 * 1024) {
      setPhotoError("Each photo must be 12 MB or smaller.");
      return;
    }
    try {
      const compressed = await compressImageFile(f);
      setPhotos((p) => ({ ...p, [key]: compressed.dataUrl }));
      setPhotoBlobs((p) => ({ ...p, [key]: compressed.blob }));
      invalidate(key !== "bark" && key !== "whole");
    } catch {
      setPhotoError("That image could not be read. Try another photo of the tree.");
    }
  }

  function clearPhoto(key: PhotoKey) {
    setPhotos(({ [key]: _photo, ...rest }) => rest);
    setPhotoBlobs(({ [key]: _blob, ...rest }) => rest);
    invalidate(key !== "bark" && key !== "whole");
  }

  async function handleQuickSampleLoad(kind: "healthy" | "stressed") {
    setPhotoError(null);
    try {
      const samples = SAMPLE_PHOTOS[kind];
      const blobs: PhotoBlobs = {};
      for (const [key, url] of Object.entries(samples) as [PhotoKey, string][]) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Sample photo missing: ${url}`);
        blobs[key] = await res.blob();
      }
      setPhotos({ ...samples });
      setPhotoBlobs(blobs);
      invalidate(true);
    } catch {
      setPhotoError("The sample photos couldn't be loaded. Check your connection and retry.");
    }
  }

  async function runAnalysis(useModel = true) {
    if (!canAnalyse) return;
    const run = ++runId.current;
    setAnalysing(true);
    setPhotoError(null);
    setModelError(null);
    let reading = leaf;
    if (useModel && !reading) {
      try {
        reading = await analyzeLeafOnApi(photoBlobs);
      } catch (error) {
        if (run !== runId.current) return;
        setModelError(error instanceof Error ? error.message : "Leaf analysis failed.");
        setAnalysing(false);
        return;
      }
      if (run !== runId.current) return;
      setLeaf(reading);
      setSpecies(reading.recognised ? (reading.candidates[0]?.name ?? "") : "");
    }
    try {
      const result = await screenTreeHealthFromPhotos(photos, symptoms, reading);
      if (run === runId.current) setScreening(result);
    } catch {
      if (run === runId.current)
        setPhotoError("Could not analyse the uploaded photos. Please try again.");
    } finally {
      if (run === runId.current) setAnalysing(false);
    }
  }

  function startAnother() {
    setReceipt(null);
    setPhotos({});
    setPhotoBlobs({});
    setSymptoms([]);
    setVoiceNoteUrl(undefined);
    setFieldRemarks("");
    setGirth("");
    setHeight("");
    invalidate(true);
    setStamp(new Date().toLocaleString());
    locate();
    window.scrollTo({ top: 0 });
  }

  async function save() {
    if (!gps || saving || !screening || !chosenSpecies) return;
    setSaving(true);
    const scan = makeScan(
      g,
      h,
      symptoms,
      Object.keys(photos) as PhotoKey[],
      new Date().toISOString(),
      {
        photoUrls: photos,
        voiceNoteUrl,
        notes: fieldRemarks,
        analysis: leaf ? toScanAnalysis(leaf) : undefined,
        diseaseId: screening.primaryDisease.id,
        health: {
          scores: screening.organScores,
          score: screening.overallHealthScore,
          category: screening.category,
          diseaseId: screening.primaryDisease.id,
          diseaseName: screening.primaryDisease.commonName,
        },
      },
    );

    try {
      const created = await createTreeOnApi({
        species: chosenSpecies,
        lat: gps.lat,
        lng: gps.lng,
        locationAccuracyM: gps.accuracy,
        zone,
        candidates: leaf?.candidates ?? [],
        scan,
      });
      const savedScan = created.scans[created.scans.length - 1];
      if (savedScan && Object.keys(photoBlobs).length > 0) {
        try {
          await uploadScanPhotos(created.id, savedScan.id, photoBlobs);
        } catch {
          toast.warning(`${created.id} is saved, but its photos didn't upload.`, {
            description:
              "The tree and its health scan are on the map; only the photos are missing.",
          });
        }
      }
      void queryClient.invalidateQueries({ queryKey: ["me", "activity"] });
      setReceipt(created);
    } catch {
      // Nothing is written locally: a browser-only record would be overwritten on the next sync.
      toast.error("Couldn't save this tree to Leafora.", {
        description: "Your photos and notes are still here. Check your connection and retry.",
        action: { label: "Retry", onClick: () => void save() },
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHead
        eyebrow="Guided field capture"
        title="Seven inputs feed the AI — three are compulsory to identify."
        intro="Leaf upper surface, bark, and whole tree crown are mandatory. A vision model reads the leaf to suggest the species and spot disease; bark and crown are scored by colour."
      />

      <div className="sheet">
        <div className="shell grid gap-12 md:grid-cols-12">
          {/* Left Column: Capture Inputs */}
          <div className="space-y-12 md:col-span-7">
            {/* Section 1: Photographs */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="max-w-md">
                  <h2 className="text-4xl">{t.photographsHeading}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Follow the camera guide for each required photo: leaf, bark, then whole crown.
                    Health scoring uses those photos plus any field signs you select.
                  </p>
                  {nextRequired && (
                    <p className="mt-3 rounded-sm border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
                      Next guided shot: {nextRequired.label}. {nextRequired.cue}.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleQuickSampleLoad("healthy")}
                    className="flex items-center gap-1.5 rounded-xs border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Load healthy sample
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickSampleLoad("stressed")}
                    className="flex items-center gap-1.5 rounded-xs border border-stressed/40 bg-stressed/10 px-3 py-1.5 text-xs font-medium text-stressed hover:bg-stressed/20 transition-colors"
                  >
                    Load stressed sample
                  </button>
                </div>
              </div>
              {photoError && (
                <p role="alert" className="mt-3 text-xs text-destructive">
                  {photoError}
                </p>
              )}

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {CAPTURE_INPUTS.map((inp, i) => (
                  <TreePhotoCapture
                    key={inp.key}
                    label={inp.label}
                    cue={inp.cue}
                    required={inp.required}
                    index={i}
                    previewUrl={photos[inp.key]}
                    onFile={(file) => void onFile(inp.key, file)}
                    onClear={() => clearPhoto(inp.key)}
                  />
                ))}
              </div>
            </section>

            {/* Section 2: Measurements & GPS */}
            <section className="grid gap-6 sm:grid-cols-2 border-t pt-8">
              <Field
                label={t.girthLabel}
                value={girth}
                onChange={setGirth}
                error={girth !== "" && !(g > 0 && g < 2000) ? "Enter 1–2000 cm" : ""}
              />
              <Field
                label={t.heightLabel}
                value={height}
                onChange={setHeight}
                error={height !== "" && !(h > 0 && h < 80) ? "Enter 1–80 m" : ""}
              />

              <label className="block sm:col-span-2">
                <span className="eyebrow text-muted-foreground">{t.campusZoneLabel}</span>
                <select
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="mt-2 w-full rounded-sm border border-input bg-card px-3 py-3 text-sm font-medium"
                >
                  {(campusMeta?.zones ?? ZONES).map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>

              <div className="rule pt-4 text-sm sm:col-span-2">
                <span className="eyebrow text-muted-foreground">Auto-Captured Field Metadata</span>
                <p className="mt-2 font-mono text-xs">
                  {gps
                    ? `${gps.lat.toFixed(5)}°N, ${gps.lng.toFixed(5)}°E · ${gps.src}`
                    : "Locating GPS…"}{" "}
                  · {stamp}
                </p>
                <button
                  type="button"
                  onClick={() => locate()}
                  className="mt-2 text-xs text-primary underline underline-offset-4"
                >
                  Refresh GPS coordinates
                </button>
              </div>
            </section>

            {/* Section 3: Physical Field Observations */}
            <section className="border-t pt-8">
              <h2 className="text-4xl">{t.fieldObservationsHeading}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Select any signs of disease or structural stress you can see. They count towards the
                score alongside the photos.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {SYMPTOMS.map((s) => {
                  const on = symptoms.includes(s.key);
                  return (
                    <button
                      key={s.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setSymptoms(
                          on ? symptoms.filter((x) => x !== s.key) : [...symptoms, s.key],
                        );
                        invalidate(false);
                      }}
                      className={`rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                        on
                          ? "border-ink bg-ink text-ink-foreground shadow-xs"
                          : "hover:border-foreground/60"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 4: Voice Notes & Remarks */}
            <section className="border-t pt-8 space-y-4">
              <VoiceNoteRecorder
                onAudioRecorded={(url) => setVoiceNoteUrl(url)}
                existingAudioUrl={voiceNoteUrl}
              />
              <div>
                <label className="block text-xs font-medium text-muted-foreground">
                  Field Inspection Remarks (Optional)
                </label>
                <textarea
                  value={fieldRemarks}
                  onChange={(e) => setFieldRemarks(e.target.value)}
                  placeholder="e.g. Tree leans 8 degrees toward library walkway; root collar partially paved with asphalt."
                  rows={2}
                  className="mt-1 w-full rounded-xs border bg-card p-3 text-sm font-sans"
                />
              </div>
            </section>
          </div>

          {/* Right Column: AI Analysis Engine */}
          <aside className="md:col-span-5">
            <div className="sticky top-24 rounded-lg border bg-card p-6 shadow-lift md:p-8 space-y-6">
              <div className="flex items-center justify-between border-b pb-3">
                <p className="eyebrow text-primary">Species and health screening</p>
                <span className="rounded-xs bg-healthy/12 px-2.5 py-1 text-xs font-semibold text-healthy">
                  {leaf
                    ? `Read in ${(leaf.elapsedMs / 1000).toFixed(1)} s`
                    : "BioCLIP vision model"}
                </span>
              </div>

              {!screening ? (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-3xl font-display">Ready for AI Screening</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Add the 3 compulsory photos, then select any visible health indicators. The
                      score uses both the photos and those indicators.
                    </p>
                  </div>

                  <ul className="space-y-2 text-sm font-medium">
                    {required.map((r) => (
                      <li
                        key={r.key}
                        className={
                          photos[r.key]
                            ? "text-healthy flex items-center gap-2"
                            : "text-muted-foreground flex items-center gap-2"
                        }
                      >
                        <span>{photos[r.key] ? "✓" : "○"}</span>
                        <span>{r.label}</span>
                      </li>
                    ))}
                    <li
                      className={
                        measuresOk
                          ? "text-healthy flex items-center gap-2"
                          : "text-muted-foreground flex items-center gap-2"
                      }
                    >
                      <span>{measuresOk ? "✓" : "○"}</span>
                      <span>Girth and Height</span>
                    </li>
                    <li
                      className={
                        gps
                          ? "text-healthy flex items-center gap-2"
                          : "text-muted-foreground flex items-center gap-2"
                      }
                    >
                      <span>{gps ? "✓" : "○"}</span>
                      <span>Campus GPS locked</span>
                    </li>
                  </ul>

                  <button
                    disabled={!canAnalyse || analysing}
                    onClick={() => void runAnalysis()}
                    className="w-full rounded-sm bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-lift transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {analysing ? "Reading uploaded photos…" : t.analyseButton}
                  </button>
                  {modelError && (
                    <div role="alert" className="space-y-2 text-xs">
                      <p className="text-destructive">{modelError}</p>
                      <button
                        type="button"
                        onClick={() => void runAnalysis(false)}
                        className="font-semibold text-primary underline underline-offset-4"
                      >
                        Continue and choose the species myself
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Result Navigation Tabs */}
                  <div className="flex rounded-xs border bg-muted/40 p-1 text-xs">
                    {(
                      [
                        ["health", "Species & health"],
                        ["leaf", "Leaf details"],
                        ["heatmap", "Heatmap"],
                      ] as const
                    ).map(([tab, label]) => (
                      <button
                        key={tab}
                        type="button"
                        aria-pressed={activeTab === tab}
                        disabled={tab !== "health" && !leaf}
                        onClick={() => setActiveTab(tab)}
                        className={`flex-1 rounded-xs py-1.5 font-medium transition-colors disabled:opacity-40 ${
                          activeTab === tab
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Tab 1: Health Screening */}
                  {activeTab === "health" && (
                    <div className="space-y-5">
                      {/* Top-3 Species Candidate Selector */}
                      <fieldset className="rounded-md border bg-background/50 p-4">
                        <legend className="eyebrow text-muted-foreground px-1">
                          {t.top3CandidatesTitle}
                        </legend>
                        {leaf && !leaf.recognised && (
                          <p role="status" className="mt-1 text-xs text-stressed">
                            This doesn't look like one of the {SPECIES.length} trees the model
                            knows. Pick or type the species below.
                          </p>
                        )}
                        <div className="space-y-2 mt-1">
                          {leaf?.candidates.map((c) => {
                            const info = speciesInfo(c.name);
                            return (
                              <label
                                key={c.name}
                                className={`flex cursor-pointer items-center justify-between rounded-xs p-2 text-sm transition-colors ${
                                  species === c.name
                                    ? "bg-primary/10 font-semibold"
                                    : "hover:bg-muted"
                                }`}
                              >
                                <span className="flex items-center gap-3">
                                  <input
                                    type="radio"
                                    name="speciesSelect"
                                    checked={species === c.name}
                                    onChange={() => setSpecies(c.name)}
                                    className="accent-primary"
                                  />
                                  <span>
                                    {c.name}
                                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                                      {info.kannadaName}
                                    </span>
                                    <span className="block text-[11px] font-normal italic text-muted-foreground">
                                      {info.scientific}
                                    </span>
                                  </span>
                                </span>
                                <span className="font-mono text-xs font-bold text-primary">
                                  {c.confidence}%
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="mt-3 grid gap-2 border-t pt-3">
                          <select
                            aria-label="Choose the species yourself"
                            value={listed ? species : ""}
                            onChange={(e) => setSpecies(e.target.value)}
                            className="rounded-xs border border-input bg-card px-2 py-2 text-xs"
                          >
                            <option value="">Not in this list</option>
                            {SPECIES.map((sp) => (
                              <option key={sp.name}>{sp.name}</option>
                            ))}
                          </select>
                          {!listed && (
                            <input
                              aria-label="Species name"
                              value={species}
                              maxLength={120}
                              onChange={(e) => setSpecies(e.target.value)}
                              placeholder="Type the species, e.g. Mango"
                              className="rounded-xs border border-input bg-card px-2 py-2 text-xs"
                            />
                          )}
                        </div>
                      </fieldset>

                      {/* Overall Health Score Card */}
                      <div className="flex items-end justify-between border-b pb-4">
                        <div>
                          <span className="eyebrow text-muted-foreground">
                            {t.healthScoreTitle}
                          </span>
                          <div className="mt-1 flex items-baseline gap-3">
                            <span className="font-display text-7xl font-bold leading-none">
                              {screening.overallHealthScore}
                            </span>
                            <span className="text-sm text-muted-foreground">/ 100</span>
                          </div>
                        </div>
                        <HealthBadge cat={screening.category} />
                      </div>

                      {/* Detected Pathogen Card */}
                      <div className="rounded-xs border bg-muted/30 p-3 text-xs space-y-1">
                        <p className="text-muted-foreground">
                          {leaf
                            ? `The model puts this leaf at ${Math.round(leaf.diseasedProbability * 100)}% likely diseased. `
                            : "The leaf was scored by colour only. "}
                          Bark and crown are scored by colour, plus the signs you selected
                          {symptoms.length > 0 ? `: ${symptoms.length} selected.` : "."}
                        </p>
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-foreground">
                            Looks most like: {screening.primaryDisease.commonName}
                          </span>
                          <span className="rounded-xs bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                            {screening.primaryDisease.severityLevel}
                          </span>
                        </div>
                        <p className="text-muted-foreground font-serif italic">
                          {screening.primaryDisease.pathogen}
                        </p>
                        <p className="text-muted-foreground pt-1">
                          {screening.primaryDisease.description}
                        </p>
                      </div>

                      {/* Organ Sub-Score Progress Bars */}
                      <div className="space-y-2 text-xs">
                        {(Object.keys(HEALTH_WEIGHTS) as (keyof typeof HEALTH_WEIGHTS)[]).map(
                          (k) => (
                            <div key={k} className="flex items-center gap-3">
                              <span className="w-28 capitalize font-medium">
                                {k} · {HEALTH_WEIGHTS[k] * 100}%
                              </span>
                              <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    screening.organScores[k] >= 80
                                      ? "bg-healthy"
                                      : screening.organScores[k] >= 60
                                        ? "bg-watch"
                                        : screening.organScores[k] >= 40
                                          ? "bg-stressed"
                                          : "bg-critical"
                                  }`}
                                  style={{ width: `${screening.organScores[k]}%` }}
                                />
                              </div>
                              <span className="w-8 text-right font-mono font-semibold">
                                {screening.organScores[k]}
                              </span>
                            </div>
                          ),
                        )}
                      </div>

                      {/* Care Plan */}
                      <div className="rounded-md border bg-background/50 p-4 space-y-2 text-xs">
                        <span className="eyebrow text-muted-foreground">{t.carePlanTitle}</span>
                        <ul className="list-disc space-y-1.5 pl-4 text-foreground">
                          {screening.carePlan.map((step, idx) => (
                            <li
                              key={idx}
                              className={
                                idx === 0 && screening.arboristFlagNeeded
                                  ? "font-bold text-critical"
                                  : ""
                              }
                            >
                              {step}
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Carbon Estimate Summary */}
                      <div className="rounded-xs border bg-muted/20 p-3 text-xs space-y-1">
                        <span className="eyebrow text-muted-foreground">
                          {t.carbonEstimateTitle}
                        </span>
                        <p className="font-mono text-foreground font-semibold">
                          {eco.co2StoredKg.toLocaleString()} kg CO₂e · {eco.totalCarbonKg} kg C ·{" "}
                          {eco.totalBiomassKg} kg Biomass
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Annual O₂: {eco.annualOxygenKg} kg/yr (supports{" "}
                          {eco.peopleOxygenSupported} people)
                        </p>
                      </div>
                    </div>
                  )}

                  {activeTab === "leaf" && leaf && <LeafSegmentationView analysis={leaf} />}

                  {activeTab === "heatmap" && leaf && (
                    <div className="space-y-4">
                      <p className="text-xs text-muted-foreground">
                        Each part of the photo is hidden in turn. The warmer a patch, the more the
                        model's answer depended on it.
                      </p>
                      <LeafHeatmap
                        imageSrc={photos.leafFront}
                        heat={leaf.speciesHeat}
                        caption={`Why ${leaf.candidates[0]?.name}`}
                      />
                      <LeafHeatmap
                        imageSrc={photos.leafFront}
                        heat={leaf.healthHeat}
                        caption={
                          leaf.diseasedProbability > 0.5
                            ? "Why it looks diseased"
                            : "Why it looks healthy"
                        }
                      />
                    </div>
                  )}

                  {/* Action to Log on Campus Map */}
                  <button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving || !chosenSpecies}
                    aria-busy={saving}
                    className="press w-full rounded-sm bg-ink px-6 py-3.5 text-sm font-semibold text-ink-foreground shadow-lift disabled:opacity-70 [@media(hover:hover)]:hover:bg-primary [@media(hover:hover)]:hover:text-primary-foreground"
                  >
                    {saving
                      ? "Saving to the campus map…"
                      : chosenSpecies
                        ? t.logOnMapButton
                        : "Choose a species to log this tree"}
                  </button>
                  <p className="text-center text-[11px] text-muted-foreground">
                    Proactive screening record — structural and chemical interventions require
                    arborist review.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
      {receipt && (
        <TreeReceipt
          tree={receipt}
          loggedBy={user?.name}
          onClose={() => void navigate({ to: "/trees/$id", params: { id: receipt.id } })}
          primary={{
            label: `Open ${receipt.id}`,
            onClick: () => void navigate({ to: "/trees/$id", params: { id: receipt.id } }),
          }}
          secondary={{ label: "Log another", onClick: startAnother }}
        />
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error: string;
}) {
  return (
    <label className="block">
      <span className="eyebrow text-muted-foreground">{label}</span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        aria-invalid={!!error}
        className={`mt-2 w-full rounded-sm border bg-card px-3 py-3 font-mono text-sm ${
          error ? "border-destructive" : "border-input"
        }`}
      />
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}
