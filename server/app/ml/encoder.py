"""BioCLIP image encoder (ONNX, int8). Training and serving share this preprocessing."""

from __future__ import annotations

import hashlib
import io
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ENCODER_NAME = "bioclip-vit-b16-int8"
ENCODER_REVISION = "ca2ac3d62d33c341c3b97ea638428c9bb8f4e195"
ENCODER_SHA256 = "17dc72c40875d003caafb2c2d7c7805d5b118dd3a2080b4b661b47c333a0ffe1"
ENCODER_URL = (
    "https://huggingface.co/TomHarteveld/bioclip-vision-onnx/resolve/"
    f"{ENCODER_REVISION}/onnx/vision_model_quantized.onnx"
)

INPUT_SIZE = 224
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)


def load_image(payload: bytes) -> Image.Image:
    """Decode a photo upright, in RGB. Raises OSError / ValueError for bad files."""
    image = Image.open(io.BytesIO(payload))
    image = ImageOps.exif_transpose(image)
    return image.convert("RGB")


def center_crop(image: Image.Image) -> Image.Image:
    """The square the model sees: shortest edge to 224, then a centre crop."""
    return ImageOps.fit(image, (INPUT_SIZE, INPUT_SIZE), Image.Resampling.BICUBIC)


def to_tensor(square: Image.Image) -> np.ndarray:
    pixels = np.asarray(square, dtype=np.float32) / 255.0
    return ((pixels - MEAN) / STD).transpose(2, 0, 1)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download_encoder(path: Path) -> None:
    """Fetch the pinned weights, checking their hash before they are used."""
    if path.exists() and _sha256(path) == ENCODER_SHA256:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".part")
    urllib.request.urlretrieve(ENCODER_URL, partial)  # noqa: S310 - pinned https URL
    actual = _sha256(partial)
    if actual != ENCODER_SHA256:
        partial.unlink()
        raise RuntimeError(f"Encoder checksum mismatch: {actual}")
    os.replace(partial, path)


class Encoder:
    def __init__(self, path: Path, threads: int = 3, workers: int = 3) -> None:
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        self._session = ort.InferenceSession(
            str(path), options, providers=["CPUExecutionProvider"]
        )
        self._pool = ThreadPoolExecutor(workers, thread_name_prefix="encoder")

    def _one(self, tensor: np.ndarray) -> np.ndarray:
        return self._session.run(None, {"pixel_values": tensor[None]})[0][0]

    def embed(self, tensors: np.ndarray) -> np.ndarray:
        """L2-normalised embeddings, one 512-d row per image.

        Images go through one at a time: the int8 graph picks its quantisation range per
        call, so batching would let photos change each other's embeddings.
        """
        out = np.stack(list(self._pool.map(self._one, tensors))).astype(np.float32)
        return out / np.linalg.norm(out, axis=1, keepdims=True)


if __name__ == "__main__":
    import sys

    download_encoder(Path(sys.argv[1]))
