import type { SpeciesInfo, Tree } from "./trees";

const WIDTH = 1200;
const HEIGHT = 1500;
const INK = "#1c2433";

/** Draw the tree's tag as a print-quality picture (10 × 12.5 cm at 300 dpi). */
export function drawTag(
  tree: Tree,
  species: SpeciesInfo,
  facts: [label: string, value: string][],
  qr: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable for the tag image.");

  const line = (text: string, y: number, font: string, x = WIDTH / 2) => {
    ctx.font = font;
    ctx.fillText(text, x, y, WIDTH - 140);
  };

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.strokeRect(30, 30, WIDTH - 60, HEIGHT - 60);

  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  line("LEAFORA · BMSIT&M", 120, "600 44px sans-serif");
  line(tree.id, 270, "800 150px monospace");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, WIDTH / 2 - 320, 320, 640, 640);
  line(tree.species, 1055, "700 76px sans-serif");
  line(
    [species.kannadaName, species.scientific].filter(Boolean).join(" · "),
    1120,
    "italic 40px sans-serif",
  );
  line(tree.zone, 1180, "40px sans-serif");

  const column = (WIDTH - 120) / facts.length;
  facts.forEach(([label, value], i) => {
    const x = 60 + column * (i + 0.5);
    line(label, 1280, "32px sans-serif", x);
    line(value, 1335, "700 46px sans-serif", x);
  });
  line("Scan to see this tree's health, log care or adopt it", 1425, "34px sans-serif");
  return canvas;
}

export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the tag image.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
