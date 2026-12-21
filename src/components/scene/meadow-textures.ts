import * as THREE from "three";
import { seeded } from "./meadow-terrain";

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d")! };
}

function toTexture(canvas: HTMLCanvasElement) {
  // Every scene shader works directly in display space, so no colour conversion is wanted.
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function petalPath(ctx: CanvasRenderingContext2D, len: number, width: number) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-width * 0.55, -len * 0.3, -width * 0.72, -len * 0.82, -width * 0.36, -len);
  // Cosmos petals end in small notches.
  ctx.lineTo(-width * 0.16, -len * 0.95);
  ctx.lineTo(0, -len * 1.02);
  ctx.lineTo(width * 0.16, -len * 0.95);
  ctx.lineTo(width * 0.36, -len);
  ctx.bezierCurveTo(width * 0.72, -len * 0.82, width * 0.55, -len * 0.3, 0, 0);
  ctx.closePath();
}

/**
 * Four cosmos flowers on stems, side by side. Petals are painted in neutral greys so the shader
 * can tint them; the stem and centre keep their own colour.
 */
export function flowerAtlas() {
  const cell = 256;
  const { canvas, ctx } = makeCanvas(cell * 4, cell * 2);
  const rand = seeded(5);
  const squash = [0.94, 0.66, 0.44, 0.8];

  for (let i = 0; i < 4; i++) {
    const cx = cell * i + cell / 2;
    const cy = 118;
    ctx.save();
    ctx.translate(cx, cy);

    ctx.strokeStyle = "#4f7a2f";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.quadraticCurveTo(14 - i * 9, 200, -6 + i * 4, 392);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let l = 0; l < 9; l++) {
      const y = 150 + l * 26;
      const dir = l % 2 ? 1 : -1;
      ctx.strokeStyle = l % 3 ? "#5b8c34" : "#3f6a28";
      ctx.beginPath();
      ctx.moveTo(4, y);
      ctx.quadraticCurveTo(dir * 26, y - 14, dir * (44 + rand() * 22), y - 34 - rand() * 18);
      ctx.stroke();
    }

    ctx.rotate((i - 1.5) * 0.14);
    ctx.scale(1, squash[i]!);
    const petals = 8;
    for (let p = 0; p < petals; p++) {
      ctx.save();
      ctx.rotate((p / petals) * Math.PI * 2 + i * 0.3);
      const len = 98 + rand() * 12;
      petalPath(ctx, len, 82);
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      const base = p % 2 ? 246 : 226;
      g.addColorStop(0, `rgb(${base - 74},${base - 74},${base - 70})`);
      g.addColorStop(0.35, `rgb(${base - 18},${base - 18},${base - 16})`);
      g.addColorStop(1, `rgb(${base},${base},${base})`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(120,120,122,0.22)";
      ctx.lineWidth = 1.5;
      for (const v of [-16, 0, 16]) {
        ctx.beginPath();
        ctx.moveTo(v * 0.2, -22);
        ctx.quadraticCurveTo(v, -len * 0.5, v * 1.1, -len * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
    for (let d = 0; d < 70; d++) {
      const r = Math.sqrt(rand()) * 20;
      const a = rand() * Math.PI * 2;
      ctx.fillStyle = d % 3 ? "#f2b824" : "#c9820f";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  return toTexture(canvas);
}

/** A tuft of five-petalled blossoms, used as a point sprite for the trees. */
export function blossomTuft() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = seeded(17);
  for (let i = 0; i < 17; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 84;
    const s = 21 + rand() * 13;
    ctx.save();
    ctx.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    ctx.rotate(rand() * 6);
    ctx.scale(1, 0.72 + rand() * 0.28);
    const tone = 206 + Math.floor(rand() * 48);
    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.rotate((p / 5) * Math.PI * 2);
      const g = ctx.createRadialGradient(0, 0, 1, 0, -s * 0.6, s);
      g.addColorStop(0, `rgb(${tone - 50},${tone - 50},${tone - 50})`);
      g.addColorStop(0.6, `rgb(${tone},${tone},${tone})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.58, s * 0.42, s * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = "rgb(150,150,150)";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return toTexture(canvas);
}
