// Client for the recognition model served by the API (server/app/ml).
import { apiFetch } from "./auth";
import type { ColourRatios } from "./image-health";
import type { PhotoKey } from "./trees";

export interface LeafShape {
  /** Longest side divided by shortest side of the leaf's silhouette. */
  aspectRatio: number;
  /** Leaf area as a share of its convex hull: 1 is a plain oval, lower is lobed or compound. */
  solidity: number;
  outline: string;
  coverage: number;
}

/** The part of a result that is stored with the scan. */
export interface ScanAnalysis {
  modelVersion: string;
  /** False when the photo looks more like a tree outside the catalogue. */
  recognised: boolean;
  otherConfidence: number;
  diseasedProbability: number;
  speciesHeat: number[][];
  healthHeat: number[][];
}

export interface LeafAnalysis extends ScanAnalysis {
  candidates: { name: string; confidence: number }[];
  leafColour: Omit<ColourRatios, "sampled">;
  /** Null unless one whole leaf stands clear of the background. */
  leafShape: LeafShape | null;
  elapsedMs: number;
}

export interface ModelCard {
  version: string;
  encoder: string;
  species: {
    trainPhotos: number;
    testPhotos: number;
    top1: number;
    top3: number;
    otherTreesDeclined: number;
  };
  leafHealth: {
    labelledPhotos: number;
    rocAuc: number;
    diseasedFound: number;
    healthyCleared: number;
    outdoorFlagged: number;
  };
}

/** Close-ups the model reads. Bark and crown photos are scored separately, by colour. */
const MODEL_PHOTOS: PhotoKey[] = ["leafFront", "leafBack", "flower"];

export async function analyzeLeafOnApi(
  photos: Partial<Record<PhotoKey, Blob>>,
): Promise<LeafAnalysis> {
  const body = new FormData();
  for (const key of MODEL_PHOTOS) {
    const blob = photos[key];
    if (blob) body.append(key, blob, `${key}.jpg`);
  }
  const res = await apiFetch("/ml/analyze", { method: "POST", body });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Leaf analysis failed (${res.status}).`);
  }
  return (await res.json()) as LeafAnalysis;
}

export async function fetchModelCard(): Promise<ModelCard> {
  const res = await apiFetch("/ml/model");
  if (!res.ok) throw new Error(`Failed to load the model card (${res.status})`);
  return (await res.json()) as ModelCard;
}

export function toScanAnalysis(result: LeafAnalysis): ScanAnalysis {
  const { modelVersion, recognised, otherConfidence, diseasedProbability } = result;
  const { speciesHeat, healthHeat } = result;
  return {
    modelVersion,
    recognised,
    otherConfidence,
    diseasedProbability,
    speciesHeat,
    healthHeat,
  };
}
