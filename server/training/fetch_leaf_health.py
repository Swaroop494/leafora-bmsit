"""Download healthy and diseased leaf photos (Mendeley hb74ynkjcn v5, CC BY 4.0).

    python -m training.fetch_leaf_health <data-dir>

Originals are 24 MP, so each is shrunk to 640 px as it arrives.
"""

from __future__ import annotations

import io
import json
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

from training.fetch_species_photos import _open

API = "https://data.mendeley.com/public-api/datasets/hb74ynkjcn"
VERSION = 5
PER_FOLDER = 24
# Jamun and Honge are campus species, so they are sampled more heavily.
PER_CAMPUS_FOLDER = 45


def main(data_dir: Path) -> None:
    images = data_dir / "health"
    images.mkdir(parents=True, exist_ok=True)
    folders = json.loads(_open(f"{API}/folders/{VERSION}"))
    names = {f["id"]: f["name"] for f in folders}
    rows = []
    for folder in sorted(folders, key=lambda f: f["id"]):
        if folder["name"] not in ("healthy", "diseased"):
            continue
        plant = names[folder["parent_id"]].split(" (")[0]
        files = json.loads(_open(f"{API}/files?folder_id={folder['id']}&version={VERSION}"))
        limit = PER_CAMPUS_FOLDER if plant in ("Jamun", "Pongamia Pinnata") else PER_FOLDER
        for item in random.Random(7).sample(files, min(limit, len(files))):
            rows.append(
                {
                    "file": f"{item['id']}.jpg",
                    "plant": plant,
                    "diseased": folder["name"] == "diseased",
                    "url": item["content_details"]["download_url"],
                }
            )

    def download(row: dict) -> bool:
        path = images / row["file"]
        if path.exists():
            return True
        try:
            image = Image.open(io.BytesIO(_open(row["url"]))).convert("RGB")
            image.thumbnail((640, 640))
            image.save(path, quality=90)
        except OSError:
            return False
        return True

    with ThreadPoolExecutor(12) as pool:
        ok = list(pool.map(download, rows))
    kept = [row for row, good in zip(rows, ok) if good]
    (data_dir / "health.json").write_text(json.dumps(kept, indent=1), encoding="utf-8")
    print(f"kept {len(kept)} of {len(rows)} photos")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
