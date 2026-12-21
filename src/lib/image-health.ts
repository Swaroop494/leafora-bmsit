/**
 * Pixel-based tree health screening from uploaded field photos.
 * Scores leaf, bark, and crown images by colour ratios (green, chlorosis,
 * necrosis, dark lesions, canopy cover) and maps those signals onto the
 * existing Plant-Health-Monitoring disease and care-plan pipeline.
 */

import {
  DISEASE_DATABASE,
  generateGradCamPoints,
  screenTreeHealth,
  type DiseaseDetectionResult,
} from "./disease-detection";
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

export function scoreHealthFromSignals(
  signals: PhotoHealthSignals,
  manualSymptoms: SymptomKey[] = [],
  imageSeed = "uploaded-tree-photos",
): DiseaseDetectionResult {
  const inferred = inferSymptomsFromSignals(signals);
  const symptoms = mergeSymptoms(manualSymptoms, inferred);
  const baseline = screenTreeHealth(symptoms, imageSeed);

  const organScores = { ...baseline.organScores };
  if (signals.leaf)
    organScores.leaf = Math.min(organScores.leaf, leafScoreFromRatios(signals.leaf));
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
  if (signals.leaf && signals.leaf.pale > 0.18 && signals.leaf.green < 0.5) {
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
    gradCamAttentionPoints: generateGradCamPoints(primaryDisease.id, imageSeed),
    arboristFlagNeeded: category === "Critical" || primaryDisease.severityLevel === "Severe",
  };
}

export async function screenTreeHealthFromPhotos(
  photos: Partial<Record<PhotoKey, string>>,
  manualSymptoms: SymptomKey[] = [],
): Promise<DiseaseDetectionResult> {
  const signals = await extractPhotoHealthSignals(photos);
  const seed = Object.values(photos)
    .map((url) => url.slice(-48))
    .join("|");
  return scoreHealthFromSignals(signals, manualSymptoms, seed || "uploaded-tree-photos");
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

function fillCanvas(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  paint(ctx);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/** Local sample photos so demo screening can run without remote CORS images. */
export function makeSampleTreePhotos(
  kind: "healthy" | "stressed" = "healthy",
): Record<"leafFront" | "bark" | "whole", string> {
  const leafFront = fillCanvas(640, 480, (ctx) => {
    ctx.fillStyle = kind === "healthy" ? "#1f4d28" : "#6a6230";
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = kind === "healthy" ? "#2f8a3a" : "#b7b24a";
    ctx.beginPath();
    ctx.ellipse(320, 240, 170, 210, 0.2, 0, Math.PI * 2);
    ctx.fill();
    if (kind === "stressed") {
      ctx.fillStyle = "#6b3a1f";
      for (const [x, y, r] of [
        [250, 180, 18],
        [360, 220, 22],
        [300, 310, 16],
        [390, 280, 14],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  const bark = fillCanvas(640, 480, (ctx) => {
    ctx.fillStyle = kind === "healthy" ? "#6b4a32" : "#4a3426";
    ctx.fillRect(0, 0, 640, 480);
    ctx.strokeStyle = "#3b281c";
    ctx.lineWidth = 6;
    for (let x = 40; x < 640; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 12, 160, x - 10, 320, x + 8, 480);
      ctx.stroke();
    }
    if (kind === "stressed") {
      ctx.fillStyle = "#1a120c";
      ctx.beginPath();
      ctx.arc(280, 210, 28, 0, Math.PI * 2);
      ctx.arc(360, 300, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const whole = fillCanvas(640, 480, (ctx) => {
    ctx.fillStyle = "#87b7d9";
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#5a7d3a";
    ctx.fillRect(0, 360, 640, 120);
    ctx.fillStyle = "#6a4a30";
    ctx.fillRect(304, 250, 32, 140);
    ctx.fillStyle = kind === "healthy" ? "#2f7d38" : "#8a7a3a";
    ctx.beginPath();
    ctx.ellipse(
      320,
      190,
      kind === "healthy" ? 170 : 110,
      kind === "healthy" ? 130 : 80,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });

  return { leafFront, bark, whole };
}
