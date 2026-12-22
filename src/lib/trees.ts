// Campus tree domain types, allometric/health rules, and API/cache helpers.
// Sample trees are seeded on the backend (server/scripts/seed.py) inside the real PostGIS campus boundary.
import { apiFetch } from "./auth";
import type { ScanAnalysis } from "./leaf-ai";
import { CAMPUS_TREE_CATALOG } from "./tree-id";
import { screenTreeHealth } from "./disease-detection";
import { calculateEcosystemBenefits } from "./ecosystem-calculator";

export type HealthCategory = "Healthy" | "Watch" | "Stressed" | "Critical";

export interface SpeciesInfo {
  name: string;
  scientific: string;
  kannadaName?: string;
  hindiName?: string;
  woodDensity: number; // g/cm3
  native: boolean;
}

export const SPECIES: SpeciesInfo[] = CAMPUS_TREE_CATALOG.map((c) => ({
  name: c.name,
  scientific: c.scientific,
  kannadaName: c.kannadaName,
  hindiName: c.hindiName,
  woodDensity: c.woodDensity,
  native: c.native,
}));

/** Typical tropical hardwood (g/cm³), for trees whose species isn't in the catalogue. */
const DEFAULT_WOOD_DENSITY = 0.6;

export const CAPTURE_INPUTS = [
  {
    key: "leafFront",
    label: "Leaf — upper surface",
    cue: "Species cues, leaf spot, discolouration",
    required: true,
  },
  {
    key: "leafBack",
    label: "Leaf — underside",
    cue: "Pests, fungal growth, pigmentation",
    required: false,
  },
  { key: "bark", label: "Bark & trunk", cue: "Borer holes, cracks, oozing sap", required: true },
  {
    key: "whole",
    label: "Whole tree / crown",
    cue: "Crown dieback, canopy density, lean",
    required: true,
  },
  {
    key: "flower",
    label: "Flower or fruit",
    cue: "Optional — sharpens identification",
    required: false,
  },
] as const;
export type PhotoKey = (typeof CAPTURE_INPUTS)[number]["key"];

export const SYMPTOMS = [
  { key: "leafSpot", label: "Leaf spots (Alternaria / Cercospora)", part: "leaf", impact: 22 },
  { key: "yellowing", label: "Yellowing / chlorosis pigmentation", part: "leaf", impact: 18 },
  { key: "sap", label: "Excessive oozing sap / gummosis", part: "trunk", impact: 25 },
  { key: "borer", label: "Borer holes & frass", part: "trunk", impact: 30 },
  { key: "girthLoss", label: "Shrinking girth / cambium collapse", part: "trunk", impact: 20 },
  { key: "dieback", label: "Crown dieback & stagheading", part: "crown", impact: 35 },
  { key: "sparse", label: "Sparse foliage / defoliation", part: "crown", impact: 20 },
  { key: "compaction", label: "Paved / compacted root zone", part: "site", impact: 30 },
] as const;
export type SymptomKey = (typeof SYMPTOMS)[number]["key"];

// Proposed weights; not yet validated against arborist assessments.
export const HEALTH_WEIGHTS = { leaf: 0.35, trunk: 0.3, crown: 0.25, site: 0.1 } as const;

export interface StewardshipEntry {
  id: string;
  date: string;
  stewardName: string;
  actionType: "watering" | "mulching" | "pruning" | "compost" | "observation";
  notes: string;
}

export interface Scan {
  id: string;
  date: string;
  girthCm: number;
  heightM: number;
  symptoms: SymptomKey[];
  scores: { leaf: number; trunk: number; crown: number; site: number };
  score: number;
  category: HealthCategory;
  photos: PhotoKey[];
  photoUrls?: Partial<Record<PhotoKey, string>> | undefined;
  detectedDiseaseId?: string | undefined;
  diseaseName?: string | undefined;
  voiceNoteUrl?: string | undefined;
  notes?: string | undefined;
  /** What the recognition model reported. Absent for scans logged without a leaf photo. */
  analysis?: ScanAnalysis | null | undefined;
}

export interface Tree {
  id: string;
  species: string;
  candidates: { name: string; confidence: number }[];
  lat: number;
  lng: number;
  zone: string;
  scans: Scan[];
  adoptedBy?: string | undefined;
  adoptionDate?: string | undefined;
  stewardshipLog?: StewardshipEntry[] | undefined;
}

export function category(score: number): HealthCategory {
  if (score >= 80) return "Healthy";
  if (score >= 60) return "Watch";
  if (score >= 40) return "Stressed";
  return "Critical";
}

export function scoreHealth(symptoms: SymptomKey[], diseaseId?: string) {
  const screened = screenTreeHealth(symptoms, diseaseId);
  return {
    scores: screened.organScores,
    score: screened.overallHealthScore,
    category: screened.category,
    primaryDisease: screened.primaryDisease,
  };
}

/** Chave et al. (2014) pantropical AGB, kg. D = girth/π (cm), H in m, ρ in g/cm³. */
export function estimateCarbon(girthCm: number, heightM: number, woodDensity: number) {
  const d = girthCm / Math.PI;
  const biomassKg =
    d > 0 && heightM > 0 ? 0.0673 * Math.pow(woodDensity * d * d * heightM, 0.976) : 0;
  const carbonKg = biomassKg * 0.47;
  const co2Kg = carbonKg * 3.67;
  const eco = calculateEcosystemBenefits(girthCm, heightM, woodDensity);
  return {
    biomassKg,
    totalBiomassKg: eco.totalBiomassKg,
    carbonKg,
    co2Kg,
    annualCo2Kg: eco.annualCo2SeqKg,
    annualO2Kg: eco.annualOxygenKg,
    peopleO2: eco.peopleOxygenSupported,
    rainwaterL: eco.annualRainwaterInterceptedLiters,
  };
}

export function carePlan(
  symptoms: SymptomKey[],
  cat: HealthCategory,
  diseaseId?: string,
): string[] {
  const screened = screenTreeHealth(symptoms, diseaseId);
  return screened.carePlan;
}

/** Hazard Risk Index 0–100: higher = needs qualified review sooner. */
export function hazardIndex(scan: Scan) {
  let r = 100 - scan.score;
  if (scan.symptoms.includes("dieback")) r += 15;
  if (scan.symptoms.includes("borer")) r += 15;
  if (scan.symptoms.includes("sap")) r += 10;
  if (scan.heightM > 12) r += 8;
  return Math.min(100, Math.round(r));
}

/** "Honge" and "Honge (Indian Beech)" are the same tree; compare names without the aside. */
function shortName(name: string): string {
  return name
    .replace(/\s*\(.*\)\s*$/, "")
    .trim()
    .toLowerCase();
}

export function speciesInfo(name: string): SpeciesInfo {
  return (
    SPECIES.find((s) => shortName(s.name) === shortName(name)) ?? {
      name,
      scientific: "Species not in the catalogue",
      woodDensity: DEFAULT_WOOD_DENSITY,
      native: false,
    }
  );
}

/** Fallback zone labels; authoritative zones come from PostGIS via GET /campus/meta. */
export const ZONES = [
  "Main Block",
  "BS Narayan Block",
  "CV Raman Block",
  "Silver Jubilee Block",
  "College Canteen A",
  "BMS School of Architecture",
];

export function makeScan(
  girthCm: number,
  heightM: number,
  symptoms: SymptomKey[],
  photos: PhotoKey[],
  date = new Date().toISOString(),
  extra?:
    | {
        photoUrls?: Partial<Record<PhotoKey, string>> | undefined;
        voiceNoteUrl?: string | undefined;
        notes?: string | undefined;
        analysis?: ScanAnalysis | undefined;
        diseaseId?: string | undefined;
        health?:
          | {
              scores: Scan["scores"];
              score: number;
              category: HealthCategory;
              diseaseId: string;
              diseaseName: string;
            }
          | undefined;
      }
    | undefined,
): Scan {
  const h = extra?.health
    ? {
        scores: extra.health.scores,
        score: extra.health.score,
        category: extra.health.category,
        primaryDisease: {
          id: extra.health.diseaseId,
          commonName: extra.health.diseaseName,
        },
      }
    : scoreHealth(symptoms, extra?.diseaseId);
  return {
    id: crypto.randomUUID(),
    date,
    girthCm,
    heightM,
    symptoms,
    photos,
    photoUrls: extra?.photoUrls,
    voiceNoteUrl: extra?.voiceNoteUrl,
    notes: extra?.notes,
    analysis: extra?.analysis,
    detectedDiseaseId: h.primaryDisease.id,
    diseaseName: h.primaryDisease.commonName,
    scores: h.scores,
    score: h.score,
    category: h.category,
  };
}

const KEY = "leafora.trees.v3";

export function loadTrees(): Tree[] {
  if (typeof window === "undefined") return [];
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Tree[];
  } catch {
    return [];
  }
}

export function saveTrees(trees: Tree[]) {
  if (typeof window !== "undefined") {
    localStorage.setItem(KEY, JSON.stringify(trees));
    window.dispatchEvent(new Event("leafora:update"));
  }
}

export async function fetchTreesFromApi(): Promise<Tree[]> {
  const res = await apiFetch("/trees");
  if (!res.ok) {
    throw new Error(`Failed to fetch trees (${res.status})`);
  }
  const data = (await res.json()) as Tree[];
  saveTrees(data);
  return data;
}

export async function createTreeOnApi(payload: {
  species: string;
  lat: number;
  lng: number;
  locationAccuracyM?: number | undefined;
  zone?: string | undefined;
  candidates: { name: string; confidence: number }[];
  scan: Scan;
}): Promise<Tree> {
  const res = await apiFetch("/trees", {
    method: "POST",
    body: JSON.stringify({
      species: payload.species,
      lat: payload.lat,
      lng: payload.lng,
      locationAccuracyM: payload.locationAccuracyM ?? null,
      zone: payload.zone ?? null,
      candidates: payload.candidates,
      scan: {
        date: payload.scan.date,
        girthCm: payload.scan.girthCm,
        heightM: payload.scan.heightM,
        symptoms: payload.scan.symptoms,
        scores: payload.scan.scores,
        score: payload.scan.score,
        category: payload.scan.category,
        photos: payload.scan.photos,
        detectedDiseaseId: payload.scan.detectedDiseaseId ?? null,
        diseaseName: payload.scan.diseaseName ?? null,
        notes: payload.scan.notes ?? null,
        analysis: payload.scan.analysis ?? null,
        candidates: payload.candidates,
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to save tree (${res.status})`);
  }
  const created = (await res.json()) as Tree;
  const current = loadTrees().filter((t) => t.id !== created.id);
  saveTrees([...current, created]);
  return created;
}

export async function uploadScanPhotos(
  treeId: string,
  scanId: string,
  photos: Partial<Record<PhotoKey, Blob>>,
): Promise<void> {
  for (const [photoKey, blob] of Object.entries(photos) as [PhotoKey, Blob][]) {
    if (!blob) continue;
    const body = new FormData();
    body.append("file", blob, `${photoKey}.jpg`);
    const res = await apiFetch(
      `/trees/${encodeURIComponent(treeId)}/scans/${encodeURIComponent(scanId)}/photos/${photoKey}`,
      { method: "POST", body },
    );
    if (!res.ok) {
      throw new Error(`Failed to upload ${photoKey} photo (${res.status})`);
    }
  }
}

export async function addScanOnApi(treeId: string, scan: Scan): Promise<Tree> {
  const res = await apiFetch(`/trees/${encodeURIComponent(treeId)}/scans`, {
    method: "POST",
    body: JSON.stringify({
      date: scan.date,
      girthCm: scan.girthCm,
      heightM: scan.heightM,
      symptoms: scan.symptoms,
      scores: scan.scores,
      score: scan.score,
      category: scan.category,
      photos: scan.photos,
      detectedDiseaseId: scan.detectedDiseaseId ?? null,
      diseaseName: scan.diseaseName ?? null,
      notes: scan.notes ?? null,
      analysis: scan.analysis ?? null,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to save scan (${res.status})`);
  }
  const updated = (await res.json()) as Tree;
  saveTrees(loadTrees().map((t) => (t.id === updated.id ? updated : t)));
  return updated;
}

export async function adoptTreeOnApi(treeId: string, stewardName: string): Promise<Tree> {
  const res = await apiFetch(`/trees/${encodeURIComponent(treeId)}/adopt`, {
    method: "POST",
    body: JSON.stringify({ stewardName }),
  });
  if (!res.ok) {
    throw new Error(`Failed to adopt tree (${res.status})`);
  }
  const updated = (await res.json()) as Tree;
  saveTrees(loadTrees().map((t) => (t.id === updated.id ? updated : t)));
  return updated;
}

export async function releaseAdoptionOnApi(treeId: string): Promise<Tree> {
  const res = await apiFetch(`/trees/${encodeURIComponent(treeId)}/adopt`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(`Failed to release adoption (${res.status})`);
  }
  const updated = (await res.json()) as Tree;
  saveTrees(loadTrees().map((t) => (t.id === updated.id ? updated : t)));
  return updated;
}

export async function addStewardshipOnApi(
  treeId: string,
  entry: Omit<StewardshipEntry, "id">,
): Promise<Tree> {
  const res = await apiFetch(`/trees/${encodeURIComponent(treeId)}/stewardship`, {
    method: "POST",
    body: JSON.stringify(entry),
  });
  if (!res.ok) {
    throw new Error(`Failed to save stewardship entry (${res.status})`);
  }
  const updated = (await res.json()) as Tree;
  saveTrees(loadTrees().map((t) => (t.id === updated.id ? updated : t)));
  return updated;
}

export function latest(t: Tree): Scan {
  const scan = t.scans[t.scans.length - 1];
  if (scan) return scan;
  return {
    id: `${t.id}-empty`,
    date: new Date().toISOString(),
    girthCm: 0,
    heightM: 0,
    symptoms: [],
    scores: { leaf: 0, trunk: 0, crown: 0, site: 0 },
    score: 0,
    category: "Critical",
    photos: [],
  };
}

export const CATEGORY_CLASS: Record<HealthCategory, string> = {
  Healthy: "bg-healthy text-primary-foreground",
  Watch: "bg-watch text-ink",
  Stressed: "bg-stressed text-primary-foreground",
  Critical: "bg-critical text-primary-foreground",
};
