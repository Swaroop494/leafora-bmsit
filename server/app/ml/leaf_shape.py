"""Measure an isolated leaf: silhouette, aspect ratio, outline and colour shares."""

from __future__ import annotations

from typing import Any

import numpy as np
from PIL import Image

EDGE = 128


def _dilate(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:] |= mask[:-1]
    out[:-1] |= mask[1:]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def _central_component(mask: np.ndarray) -> np.ndarray:
    """The connected region nearest the middle of the frame."""
    ys, xs = np.nonzero(mask)
    region = np.zeros_like(mask)
    if len(ys) == 0:
        return region
    cy, cx = mask.shape[0] / 2, mask.shape[1] / 2
    nearest = np.argmin((ys - cy) ** 2 + (xs - cx) ** 2)
    region[ys[nearest], xs[nearest]] = True
    while True:
        grown = _dilate(region) & mask
        if grown.sum() == region.sum():
            return region
        region = grown


def leaf_mask(pixels: np.ndarray) -> np.ndarray:
    """Pixels that differ from the photo's border colour, joined to the centre."""
    rgb = pixels.astype(np.float32)
    border = np.concatenate([rgb[:4].reshape(-1, 3), rgb[-4:].reshape(-1, 3),
                             rgb[:, :4].reshape(-1, 3), rgb[:, -4:].reshape(-1, 3)])
    background = np.median(border, axis=0)
    spread = float(np.median(np.linalg.norm(border - background, axis=1)))
    distance = np.linalg.norm(rgb - background, axis=2)
    return _central_component(distance > max(38.0, spread * 3.0))


def _convex_hull(points: np.ndarray) -> np.ndarray:
    pts = sorted(map(tuple, points.tolist()))

    def half(seq: list[tuple[int, int]]) -> list[tuple[int, int]]:
        hull: list[tuple[int, int]] = []
        for p in seq:
            while len(hull) > 1:
                (ax, ay), (bx, by) = hull[-2], hull[-1]
                if (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax) > 0:
                    break
                hull.pop()
            hull.append(p)
        return hull[:-1]

    return np.array(half(pts) + half(pts[::-1]), dtype=np.float64)


def colour_shares(pixels: np.ndarray) -> dict[str, float]:
    """Same colour buckets as `classifyPixel` in src/lib/image-health.ts."""
    rgb = pixels.reshape(-1, 3).astype(np.float32)
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    high, low = rgb.max(1), rgb.min(1)
    value = high / 255
    saturation = np.where(high > 0, (high - low) / np.maximum(high, 1), 0)
    rules = [
        ("dark", value < 0.18),
        ("green", (g > r + 8) & (g > b + 6) & (g > 36)),
        ("yellow", (r > 130) & (g > 110) & (b < 120) & (r + g > b * 2.3) & (abs(r - g) < 70)),
        ("brown", (r > 55) & (r >= g) & (g >= b - 8) & (r - b > 18) & (value < 0.78)),
        ("pale", (value > 0.88) & (saturation < 0.12) & (abs(r - g) < 18) & (abs(g - b) < 18)),
    ]
    left = np.ones(len(rgb), dtype=bool)
    shares = {}
    for name, rule in rules:
        hit = left & rule
        shares[name] = round(float(hit.mean()), 4)
        left &= ~hit
    shares["other"] = round(float(left.mean()), 4)
    return shares


def measure_leaf(image: Image.Image) -> tuple[dict[str, Any] | None, dict[str, float]]:
    """Return (shape, colour). Shape is None unless one whole leaf stands clear of the frame."""
    small = image.copy()
    small.thumbnail((EDGE, EDGE), Image.Resampling.BILINEAR)
    pixels = np.asarray(small)
    mask = leaf_mask(pixels)
    coverage = float(mask.mean())
    edge = np.concatenate([mask[0], mask[-1], mask[:, 0], mask[:, -1]])
    isolated = 0.05 < coverage < 0.8 and float(edge.mean()) < 0.06
    if not isolated:
        return None, colour_shares(pixels)

    ys, xs = np.nonzero(mask)
    points = np.column_stack([xs, ys])
    centred = points - points.mean(0)
    _, axes = np.linalg.eigh(np.cov(centred.T))
    extent = np.ptp(centred @ axes, axis=0) + 1
    hull = _convex_hull(points)
    x, y = hull[:, 0], hull[:, 1]
    hull_area = 0.5 * abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
    solidity = min(1.0, len(points) / max(hull_area, 1.0))
    outline = "smooth, unlobed" if solidity >= 0.9 else "toothed or curved"
    if solidity < 0.72:
        outline = "lobed or compound"
    shape = {
        "aspectRatio": round(float(extent.max() / extent.min()), 2),
        "solidity": round(float(solidity), 2),
        "outline": outline,
        "coverage": round(coverage, 2),
    }
    return shape, colour_shares(pixels[mask])
