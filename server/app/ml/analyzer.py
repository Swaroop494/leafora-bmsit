"""Species and leaf-health inference for one set of field photos."""

from __future__ import annotations

import json
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from app.config import settings
from app.ml.encoder import ENCODER_SHA256, Encoder, center_crop, to_tensor
from app.ml.leaf_shape import measure_leaf

HERE = Path(__file__).resolve().parent
OTHER = "other"
GRID = 5
INPUT = 224


class ModelUnavailable(RuntimeError):
    """The encoder weights or trained heads are not installed."""


def load_metrics() -> dict[str, Any]:
    return json.loads((HERE / "metrics.json").read_text(encoding="utf-8"))


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = np.exp(logits - logits.max(axis=-1, keepdims=True))
    return shifted / shifted.sum(axis=-1, keepdims=True)


def _occluded(square: Image.Image) -> np.ndarray:
    """One copy of the photo per grid cell, with that cell replaced by the mean colour."""
    base = np.asarray(square)
    fill = base.reshape(-1, 3).mean(0).astype(np.uint8)
    step = INPUT / GRID
    # Patches overlap their neighbours slightly so a small lesion is not split unseen.
    pad = step * 0.15
    copies = []
    for row in range(GRID):
        for col in range(GRID):
            copy = base.copy()
            top, bottom = max(0, row * step - pad), min(INPUT, (row + 1) * step + pad)
            left, right = max(0, col * step - pad), min(INPUT, (col + 1) * step + pad)
            copy[int(top) : int(bottom), int(left) : int(right)] = fill
            copies.append(to_tensor(Image.fromarray(copy)))
    return np.stack(copies)


def _heat(drop: np.ndarray) -> list[list[float]]:
    """Score lost when each cell is hidden, scaled so the most important cell is 1."""
    drop = np.clip(drop, 0, None)
    peak = float(drop.max())
    grid = drop / peak if peak > 1e-6 else np.zeros_like(drop)
    return [[round(float(v), 3) for v in row] for row in grid.reshape(GRID, GRID)]


class Analyzer:
    def __init__(self, encoder_path: Path, threads: int) -> None:
        if not encoder_path.exists():
            raise ModelUnavailable(f"No encoder at {encoder_path}")
        heads = np.load(HERE / "heads.npz")
        if str(heads["encoder_sha256"]) != ENCODER_SHA256:
            raise ModelUnavailable("heads.npz was trained on a different encoder")
        self.labels = [str(v) for v in heads["species_labels"]]
        self._coef, self._bias = heads["species_coef"], heads["species_bias"]
        self._health_coef, self._health_bias = heads["health_coef"], float(heads["health_bias"][0])
        self._encoder = Encoder(encoder_path, threads)
        self._gate = threading.Semaphore(2)
        self.version = load_metrics()["version"]

    def _species_logits(self, x: np.ndarray) -> np.ndarray:
        return x @ self._coef.T + self._bias

    def _health_logit(self, x: np.ndarray) -> np.ndarray:
        return x @ self._health_coef + self._health_bias

    def analyze(self, leaf: Image.Image, extra: list[Image.Image]) -> dict[str, Any]:
        """`leaf` is the upper-surface photo; `extra` are other close-ups of the same tree."""
        started = time.perf_counter()
        square = center_crop(leaf)
        tensors = np.concatenate(
            [
                to_tensor(square)[None],
                _occluded(square),
                *[to_tensor(center_crop(image))[None] for image in extra],
            ]
        )
        with self._gate:
            x = self._encoder.embed(tensors)
        cells = GRID * GRID
        whole, hidden, others = x[:1], x[1 : 1 + cells], x[1 + cells :]

        prob = _softmax(self._species_logits(np.concatenate([whole, others]))).mean(0)
        order = [int(i) for i in np.argsort(-prob) if self.labels[i] != OTHER]
        candidates = [
            {"name": self.labels[i], "confidence": round(float(prob[i]) * 100, 1)}
            for i in order[:3]
        ]
        other = float(prob[self.labels.index(OTHER)])
        recognised = float(prob[order[0]]) > other

        top = order[0]
        species_drop = (
            self._species_logits(whole)[0, top] - self._species_logits(hidden)[:, top]
        )
        health_logit = self._health_logit(whole)[0]
        diseased = 1 / (1 + np.exp(-health_logit))
        # Show the evidence for whichever verdict was reached.
        sign = 1 if diseased > 0.5 else -1
        health_drop = sign * (health_logit - self._health_logit(hidden))

        shape, colour = measure_leaf(leaf)
        return {
            "modelVersion": self.version,
            "candidates": candidates,
            "otherConfidence": round(other * 100, 1),
            "recognised": recognised,
            "diseasedProbability": round(float(diseased), 3),
            "leafColour": colour,
            "leafShape": shape,
            "speciesHeat": _heat(species_drop),
            "healthHeat": _heat(health_drop),
            "elapsedMs": round((time.perf_counter() - started) * 1000),
        }


_lock = threading.Lock()


@lru_cache(maxsize=1)
def _build() -> Analyzer:
    return Analyzer(Path(settings.encoder_path), settings.ml_threads)


def get_analyzer() -> Analyzer:
    """The shared model, loaded on first use. Raises ModelUnavailable if not installed."""
    with _lock:
        return _build()
