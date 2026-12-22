/**
 * Tree health screening from field photos. The leaf is judged by the recognition model on the
 * API; bark and crown are scored here by colour (green, chlorosis, necrosis, dark lesions).
 */

import {
  DISEASE_DATABASE,
  screenTreeHealth,
  type DiseaseDetectionResult,
} from "./disease-detection";
import type { LeafAnalysis } from "./leaf-ai";
import type { PhotoKey, SymptomKey } from "./trees";

export interface ColourRatios {
  green: number;
  yellow: number;
  brown: number;
  dark: number;
  pale: number;
  other: number;
  sampled: number;
}

export interface PhotoHealthSignals {
  leaf?: ColourRatios;
  bark?: ColourRatios;
  crown?: ColourRatios;
}

const SAMPLE_EDGE = 192;
const MAX_UPLOAD_EDGE = 1280;
const JPEG_QUALITY = 0.84;

export function classifyPixel(
  r: number,
  g: number,
  b: number,
): keyof Omit<ColourRatios, "sampled"> {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const value = max / 255;
  const saturation = max === 0 ? 0 : (max - min) / max;

  if (value < 0.18) return "dark";
  // Light green foliage must win over the pale/mildew bucket.
  if (g > r + 8 && g > b + 6 && g > 36) return "green";
  if (r > 130 && g > 110 && b < 120 && r + g > b * 2.3 && Math.abs(r - g) < 70) return "yellow";
  if (r > 55 && r >= g && g >= b - 8 && r - b > 18 && value < 0.78) return "brown";
  if (value > 0.88 && saturation < 0.12 && Math.abs(r - g) < 18 && Math.abs(g - b) < 18) {
    return "pale";
  }
  return "other";
}

export function ratiosFromImageData(data: Uint8ClampedArray): ColourRatios {
  const counts = { green: 0, yellow: 0, brown: 0, dark: 0, pale: 0, other: 0 };
  let sampled = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 255;
    if (alpha < 16) continue;
    const bucket = classifyPixel(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    counts[bucket] += 1;
    sampled += 1;
  }
  const total = Math.max(1, sampled);
  return {
    green: counts.green / total,
    yellow: counts.yellow / total,
    brown: counts.brown / total,
    dark: counts.dark / total,
    pale: counts.pale / total,
    other: counts.other / total,
    sampled,
  };
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isUnderexposed(ratios: ColourRatios): boolean {
  return ratios.dark > 0.82 && ratios.green + ratios.yellow + ratios.brown < 0.12;
}

export function leafScoreFromRatios(ratios: ColourRatios): number {
  if (isUnderexposed(ratios)) return 62;
  let score = 100;
  score -= ratios.brown * 165;
  score -= ratios.yellow * 125;
  score -= ratios.dark * 150;
  score -= ratios.pale * 90;
  if (ratios.green < 0.28) score -= 18;
  if (ratios.green > 0.55 && ratios.brown + ratios.yellow + ratios.dark < 0.1) {
    score = Math.max(score, 88);
  }
  return clampScore(score);
}

export function barkScoreFromRatios(ratios: ColourRatios): number {
  let score = 100;
  score -= ratios.dark * 170;
  score -= ratios.pale * 40;
  // Amber / wet-looking brown patches on bark often indicate sap or gummosis.
  if (ratios.brown > 0.42 && ratios.dark > 0.08) score -= 18;
  if (ratios.green > 0.35) score -= 8;
  return clampScore(score);
}

export function crownScoreFromRatios(ratios: ColourRatios): number {
  const canopy = ratios.green + ratios.yellow * 0.45;
  let score = 38 + canopy * 70;
  score -= ratios.brown * 55;
  score -= ratios.dark * 35;
  if (ratios.green < 0.18) score -= 16;
  return clampScore(score);
}

export function inferSymptomsFromSignals(signals: PhotoHealthSignals): SymptomKey[] {
  const inferred: SymptomKey[] = [];
  if (signals.leaf && !isUnderexposed(signals.leaf)) {
    if (signals.leaf.brown + signals.leaf.dark > 0.08) inferred.push("leafSpot");
    if (signals.leaf.yellow > 0.16) inferred.push("yellowing");
  }
  if (signals.bark) {
    if (signals.bark.dark > 0.12) inferred.push("borer");
    if (signals.bark.brown > 0.38 && signals.bark.dark > 0.06) inferred.push("sap");
  }
  if (signals.crown) {
    if (signals.crown.green < 0.22) inferred.push("sparse");
    if (signals.crown.green < 0.12 || signals.crown.brown > 0.28) inferred.push("dieback");
  }
  return inferred;
}

function mergeSymptoms(manual: SymptomKey[], inferred: SymptomKey[]): SymptomKey[] {
  return Array.from(new Set([...manual, ...inferred]));
}

function categoryFromScore(score: number): DiseaseDetectionResult["category"] {
  if (score >= 80) return "Healthy";
  if (score >= 60) return "Watch";
  if (score >= 40) return "Stressed";
  return "Critical";
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read the uploaded tree photo."));
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      image.crossOrigin = "anonymous";
    }
    image.src = src;
  });
}

async function decodeImageSource(
  src: string,
): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await loadImage(src);
  } catch (error) {
    if (typeof createImageBitmap !== "function") throw error;
    const response = await fetch(src);
    const blob = await response.blob();
    return await createImageBitmap(blob);
  }
}

export async function readColourRatios(src: string): Promise<ColourRatios> {
  const image = await decodeImageSource(src);
  const scale = Math.min(1, SAMPLE_EDGE / Math.max(image.width, image.height, 1));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas is unavailable for photo analysis.");
  }
  ctx.drawImage(image, 0, 0, width, height);
  return ratiosFromImageData(ctx.getImageData(0, 0, width, height).data);
}

export async function extractPhotoHealthSignals(
  photos: Partial<Record<PhotoKey, string>>,
): Promise<PhotoHealthSignals> {
  const signals: PhotoHealthSignals = {};
  const leafSrc = photos.leafFront ?? photos.leafBack;
  if (leafSrc) signals.leaf = await readColourRatios(leafSrc);
  if (photos.bark) signals.bark = await readColourRatios(photos.bark);
  if (photos.whole) signals.crown = await readColourRatios(photos.whole);
  return signals;
}

/** Leaf score from the model's probability that the leaf is diseased. */
export function leafScoreFromProbability(diseased: number): number {
  return clampScore(100 - diseased * 65);
}

/**
 * Combine photo evidence with ticked symptoms. When the leaf model has run, it decides whether
 * the leaf is unwell; leaf colour then only suggests which condition it looks like.
 */
export function scoreHealthFromSignals(
  signals: PhotoHealthSignals,
  manualSymptoms: SymptomKey[] = [],
  diseasedProbability?: number,
): DiseaseDetectionResult {
  const modelRan = diseasedProbability !== undefined;
  const leafUnwell = modelRan && diseasedProbability > 0.5;
  let inferred = inferSymptomsFromSignals(signals);
  if (modelRan) {
    inferred = inferred.filter((s) => s !== "leafSpot" && s !== "yellowing");
    if (leafUnwell) {
      const colour = signals.leaf;
      inferred.push(
        colour && colour.yellow > colour.brown + colour.dark ? "yellowing" : "leafSpot",
      );
    }
  }
  const symptoms = mergeSymptoms(manualSymptoms, inferred);
  const baseline = screenTreeHealth(symptoms);

  const organScores = { ...baseline.organScores };
  if (modelRan) {
    organScores.leaf = Math.min(organScores.leaf, leafScoreFromProbability(diseasedProbability));
  } else if (signals.leaf) {
    organScores.leaf = Math.min(organScores.leaf, leafScoreFromRatios(signals.leaf));
  }
  if (signals.bark)
    organScores.trunk = Math.min(organScores.trunk, barkScoreFromRatios(signals.bark));
  if (signals.crown)
    organScores.crown = Math.min(organScores.crown, crownScoreFromRatios(signals.crown));

  const overallHealthScore = Math.round(
    organScores.leaf * 0.35 +
      organScores.trunk * 0.3 +
      organScores.crown * 0.25 +
      organScores.site * 0.1,
  );
  const category = categoryFromScore(overallHealthScore);

  let primaryDisease = baseline.primaryDisease;
  if (
    signals.leaf &&
    signals.leaf.pale > 0.18 &&
    signals.leaf.green < 0.5 &&
    (!modelRan || leafUnwell)
  ) {
    primaryDisease = DISEASE_DATABASE["powderyMildew"] ?? primaryDisease;
  } else if (inferred.includes("dieback") || inferred.includes("sparse")) {
    primaryDisease = DISEASE_DATABASE["crownDieback"] ?? primaryDisease;
  } else if (inferred.includes("borer")) {
    primaryDisease = DISEASE_DATABASE["trunkBorer"] ?? primaryDisease;
  } else if (inferred.includes("sap")) {
    primaryDisease = DISEASE_DATABASE["oozingSap"] ?? primaryDisease;
  } else if (inferred.includes("yellowing")) {
    primaryDisease = DISEASE_DATABASE["chlorosis"] ?? primaryDisease;
  } else if (inferred.includes("leafSpot")) {
    primaryDisease = DISEASE_DATABASE["earlyLeafSpot"] ?? primaryDisease;
  } else if (manualSymptoms.length === 0 && inferred.length === 0 && overallHealthScore >= 80) {
    primaryDisease = DISEASE_DATABASE["healthy"] ?? primaryDisease;
  } else if (manualSymptoms.includes("leafSpot")) {
    primaryDisease = DISEASE_DATABASE["earlyLeafSpot"] ?? primaryDisease;
  } else if (manualSymptoms.includes("yellowing")) {
    primaryDisease = DISEASE_DATABASE["chlorosis"] ?? primaryDisease;
  } else if (manualSymptoms.includes("borer")) {
    primaryDisease = DISEASE_DATABASE["trunkBorer"] ?? primaryDisease;
  } else if (manualSymptoms.includes("sap")) {
    primaryDisease = DISEASE_DATABASE["oozingSap"] ?? primaryDisease;
  } else if (manualSymptoms.includes("dieback") || manualSymptoms.includes("sparse")) {
    primaryDisease = DISEASE_DATABASE["crownDieback"] ?? primaryDisease;
  }

  const carePlan = [...primaryDisease.carePlanSteps];
  if (category === "Critical" || organScores.trunk < 50 || organScores.crown < 50) {
    carePlan.unshift("URGENT: Flagged for certified arborist on-site review within 7 days.");
  }

  return {
    ...baseline,
    primaryDisease,
    overallHealthScore,
    category,
    organScores,
    carePlan,
    arboristFlagNeeded: category === "Critical" || primaryDisease.severityLevel === "Severe",
  };
}

/** Score a tree from its photos, the leaf model's result and any ticked symptoms. */
export async function screenTreeHealthFromPhotos(
  photos: Partial<Record<PhotoKey, string>>,
  manualSymptoms: SymptomKey[],
  /** Null when the model is unavailable: the leaf is then scored by colour alone. */
  leaf: Pick<LeafAnalysis, "diseasedProbability" | "leafColour"> | null,
): Promise<DiseaseDetectionResult> {
  const signals = await extractPhotoHealthSignals(photos);
  if (!leaf) return scoreHealthFromSignals(signals, manualSymptoms);
  signals.leaf = { ...leaf.leafColour, sampled: 1 };
  return scoreHealthFromSignals(signals, manualSymptoms, leaf.diseasedProbability);
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

export async function compressImageFile(
  file: File,
): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await decodeImageSource(objectUrl);
    const scale = Math.min(1, MAX_UPLOAD_EDGE / Math.max(image.width, image.height, 1));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable for photo upload.");
    ctx.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Could not compress photo."))),
        "image/jpeg",
        JPEG_QUALITY,
      );
    });
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    return { dataUrl, blob, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Real, openly licensed photos for trying the capture flow. Credits: public/samples/CREDITS.md */
export const SAMPLE_PHOTOS = {
  healthy: {
    leafFront: "/samples/healthy-leaf.jpg",
    bark: "/samples/bark.jpg",
    whole: "/samples/crown.jpg",
  },
  stressed: {
    leafFront: "/samples/diseased-leaf.jpg",
    bark: "/samples/bark.jpg",
    whole: "/samples/crown.jpg",
  },
} as const;
