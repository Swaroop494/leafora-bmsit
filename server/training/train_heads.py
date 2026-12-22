"""Train the species and leaf-health heads on frozen BioCLIP embeddings.

    python -m training.train_heads <data-dir> <encoder.onnx>

Writes app/ml/heads.npz (weights) and app/ml/metrics.json (held-out results).
Needs scikit-learn; the API itself only needs numpy and onnxruntime.
"""

from __future__ import annotations

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, cross_val_predict

from app.ml.encoder import ENCODER_NAME, ENCODER_SHA256, Encoder, center_crop, load_image, to_tensor
from app.ml.leaf_shape import leaf_mask
from training.labels import CATALOG

APP_ML = Path(__file__).resolve().parents[1] / "app" / "ml"
OTHER = "other"
# Plants in the leaf-health set that the app can also name; the rest count as "other".
STUDIO_LABELS = {"Pongamia Pinnata": "Honge (Indian Beech)", "Jamun": "Jamun"}


def embed_all(encoder: Encoder, folder: Path, rows: list[dict], cache: Path) -> np.ndarray:
    files = [row["file"] for row in rows]
    if cache.exists():
        saved = np.load(cache)
        if list(saved["files"]) == files:
            return saved["x"]

    def prepare(name: str) -> np.ndarray:
        return to_tensor(center_crop(load_image((folder / name).read_bytes())))

    chunks = []
    with ThreadPoolExecutor(4) as pool:
        for i in range(0, len(files), 64):
            chunks.append(encoder.embed(np.stack(list(pool.map(prepare, files[i : i + 64])))))
    x = np.concatenate(chunks)
    np.savez(cache, x=x, files=np.array(files))
    return x


def embed_composites(
    encoder: Encoder, data_dir: Path, rows: list[dict], outdoor: list[dict], cache: Path
) -> np.ndarray:
    """Embed each studio leaf pasted over a blurred outdoor photo.

    Field photos rarely show one picked leaf, which is how students photograph them. Using the
    studio shots as they are would teach the head that a dark backdrop means Honge or Jamun.
    """
    if cache.exists():
        return np.load(cache)["x"]
    rng = np.random.default_rng(2)
    tensors = []
    for row in rows:
        leaf = load_image((data_dir / "health" / row["file"]).read_bytes())
        small = leaf.copy()
        small.thumbnail((128, 128))
        mask = Image.fromarray((leaf_mask(np.asarray(small)) * 255).astype(np.uint8))
        scene_file = outdoor[rng.integers(len(outdoor))]["file"]
        scene = load_image((data_dir / "species" / scene_file).read_bytes()).resize(leaf.size)
        merged = Image.composite(
            leaf,
            scene.filter(ImageFilter.GaussianBlur(9)),
            mask.resize(leaf.size, Image.Resampling.BILINEAR),
        )
        tensors.append(to_tensor(center_crop(merged)))
    x = encoder.embed(np.stack(tensors))
    np.savez(cache, x=x)
    return x


def pick_c(x: np.ndarray, y: np.ndarray, groups: np.ndarray, grid: list[float], **kw) -> float:
    """Choose regularisation (c = 1 / alpha) by grouped cross-validation on training data only."""
    scores = {}
    for c in grid:
        model = LogisticRegression(alpha=1 / c, max_iter=3000, **kw)
        pred = cross_val_predict(model, x, y, groups=groups, cv=GroupKFold(4))
        scores[c] = float((pred == y).mean())
    print("  CV accuracy by c:", scores)
    return max(scores, key=scores.get)


def train_species(
    x: np.ndarray, rows: list[dict], composites: np.ndarray, studio: np.ndarray, plants: np.ndarray
) -> tuple[LogisticRegression, dict]:
    y = np.array([r["label"] for r in rows])
    observers = np.array([r["observer"] for r in rows])
    train, test = next(
        GroupShuffleSplit(1, test_size=0.25, random_state=3).split(x, y, observers)
    )
    c = pick_c(x[train], y[train], observers[train], [3, 10, 30], class_weight="balanced")

    # Hold back half the Honge and Jamun leaves, and every leaf of half the other plants.
    leaf_y = np.array([STUDIO_LABELS.get(p, OTHER) for p in plants])
    outside = sorted(set(plants) - set(STUDIO_LABELS))
    seen = np.random.default_rng(2).random(len(plants)) < 0.5
    seen[np.isin(plants, outside[:5])] = True
    seen[np.isin(plants, outside[5:])] = False

    model = LogisticRegression(alpha=1 / c, max_iter=3000, class_weight="balanced").fit(
        np.vstack([x[train], composites[seen]]), np.concatenate([y[train], leaf_y[seen]])
    )
    prob = model.predict_proba(x[test])
    order = np.argsort(-prob, axis=1)
    top1 = model.classes_[order[:, 0]]
    known = y[test] != OTHER
    # In the app "other" is a verdict, not a candidate, so rank catalogue species only.
    cat_prob = prob[:, model.classes_ != OTHER]
    cat_classes = model.classes_[model.classes_ != OTHER]
    top3 = cat_classes[np.argsort(-cat_prob, axis=1)[:, :3]]
    metrics = {
        "trainPhotos": int(len(train)),
        "testPhotos": int(len(test)),
        "split": "by photographer",
        "top1": round(float((top1[known] == y[test][known]).mean()), 3),
        "top3": round(float((top3[known] == y[test][known][:, None]).any(1).mean()), 3),
        "otherTreesDeclined": round(float((top1[~known] == OTHER).mean()), 3),
        "perSpeciesRecall": {
            name: round(float((top1[y[test] == name] == name).mean()), 3) for name in CATALOG
        },
    }
    metrics["singleLeafCheck"] = studio_check(model, studio[~seen], leaf_y[~seen])
    final = LogisticRegression(alpha=1 / c, max_iter=3000, class_weight="balanced").fit(
        np.vstack([x, composites]), np.concatenate([y, leaf_y])
    )
    return final, metrics


def studio_check(model: LogisticRegression, x: np.ndarray, y: np.ndarray) -> dict:
    """Score single leaves on a plain backdrop, as photographed, that the model never saw."""
    prob = model.predict_proba(x)
    catalogue = model.classes_ != OTHER
    ranked = model.classes_[catalogue][np.argsort(-prob[:, catalogue], axis=1)]
    verdict = model.classes_[prob.argmax(1)]
    result: dict = {}
    for label in STUDIO_LABELS.values():
        mine = y == label
        result[label] = {
            "photos": int(mine.sum()),
            "top1": round(float((verdict[mine] == label).mean()), 3),
            "top3": round(float((ranked[mine, :3] == label).any(1).mean()), 3),
        }
    result["otherTreesDeclined"] = round(float((verdict[y == OTHER] == OTHER).mean()), 3)
    return result


def train_health(
    x: np.ndarray, rows: list[dict], outdoor: np.ndarray, outdoor_groups: np.ndarray
) -> tuple[LogisticRegression, dict]:
    """Studio leaves carry the labels; outdoor photos act as weakly healthy negatives."""
    y = np.array([int(r["diseased"]) for r in rows])
    plants = np.array([r["plant"] for r in rows])
    x_all = np.vstack([x, outdoor])
    y_all = np.concatenate([y, np.zeros(len(outdoor), dtype=int)])
    groups = np.concatenate([plants, outdoor_groups])
    c = pick_c(x_all, y_all, groups, [3, 10, 30, 100])

    # Leave-plants-out: every prediction is for a plant the model never trained on.
    model = LogisticRegression(alpha=1 / c, max_iter=3000)
    prob = cross_val_predict(
        model, x_all, y_all, groups=groups, cv=GroupKFold(6), method="predict_proba"
    )[:, 1]
    studio, wild = prob[: len(y)], prob[len(y) :]
    metrics = {
        "labelledPhotos": int(len(y)),
        "outdoorPhotos": int(len(outdoor)),
        "split": "each plant tested without training on it",
        "rocAuc": round(float(roc_auc_score(y, studio)), 3),
        "accuracy": round(float(((studio > 0.5) == y).mean()), 3),
        "diseasedFound": round(float((studio[y == 1] > 0.5).mean()), 3),
        "healthyCleared": round(float((studio[y == 0] <= 0.5).mean()), 3),
        "outdoorFlagged": round(float((wild > 0.5).mean()), 3),
        "perPlantAccuracy": {
            p: round(float(((studio > 0.5) == y)[plants == p].mean()), 3) for p in sorted(set(plants))
        },
    }
    return LogisticRegression(alpha=1 / c, max_iter=3000).fit(x_all, y_all), metrics


def main(data_dir: Path, encoder_path: Path) -> None:
    encoder = Encoder(encoder_path)
    species_rows = json.loads((data_dir / "species.json").read_text(encoding="utf-8"))
    health_rows = json.loads((data_dir / "health.json").read_text(encoding="utf-8"))
    xs = embed_all(encoder, data_dir / "species", species_rows, data_dir / "species.npz")
    xh = embed_all(encoder, data_dir / "health", health_rows, data_dir / "health.npz")

    composites = embed_composites(
        encoder, data_dir, health_rows, species_rows, data_dir / "composites.npz"
    )
    plants = np.array([r["plant"] for r in health_rows])
    species, species_metrics = train_species(xs, species_rows, composites, xh, plants)

    rng = np.random.default_rng(5)
    pick = rng.choice(len(species_rows), size=min(500, len(species_rows)), replace=False)
    observers = np.array([f"obs-{species_rows[i]['observer']}" for i in pick])
    health, health_metrics = train_health(xh, health_rows, xs[pick], observers)

    np.savez_compressed(
        APP_ML / "heads.npz",
        species_labels=np.array([str(c) for c in species.classes_]),
        species_coef=species.coef_.astype(np.float32),
        species_bias=species.intercept_.astype(np.float32),
        health_coef=health.coef_[0].astype(np.float32),
        health_bias=health.intercept_.astype(np.float32),
        encoder_sha256=np.array(ENCODER_SHA256),
    )
    metrics = {
        "version": "leafora-heads-1",
        "encoder": ENCODER_NAME,
        "species": species_metrics,
        "leafHealth": health_metrics,
    }
    (APP_ML / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
