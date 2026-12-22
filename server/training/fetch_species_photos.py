"""Download openly licensed iNaturalist photos used to train the species head.

    python -m training.fetch_species_photos <data-dir>

Only CC0 / CC-BY research-grade observations are used. One photo is taken per
observation, and the observer is kept so train/test splits never share a person.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from training.labels import CATALOG, OTHER_TREES

HEADERS = {"User-Agent": "python-dataset-script"}
PER_CATALOG_SPECIES = 190
PER_OTHER_SPECIES = 45


def _open(url: str) -> bytes:
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers=HEADERS)
            return urllib.request.urlopen(request, timeout=30).read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2**attempt)
    raise RuntimeError("unreachable")


def list_photos(label: str, scientific: str, limit: int) -> list[dict]:
    query = urllib.parse.urlencode(
        {
            "taxon_name": scientific,
            "quality_grade": "research",
            "photos": "true",
            "photo_license": "cc0,cc-by",
            "per_page": 200,
            "order_by": "id",
        }
    )
    results = json.loads(_open(f"https://api.inaturalist.org/v1/observations?{query}"))["results"]
    rows = []
    for obs in results:
        photo = next((p for p in obs["photos"] if p.get("license_code") in ("cc0", "cc-by")), None)
        if not photo or not obs["taxon"]["name"].startswith(scientific):
            continue
        rows.append(
            {
                "file": f"{obs['id']}.jpg",
                "label": label,
                "scientific": scientific,
                "observer": obs["user"]["id"],
                "observation": f"https://www.inaturalist.org/observations/{obs['id']}",
                "license": photo["license_code"],
                "attribution": photo["attribution"],
                "url": photo["url"].replace("/square.", "/medium."),
            }
        )
    return rows[:limit]


def main(data_dir: Path) -> None:
    images = data_dir / "species"
    images.mkdir(parents=True, exist_ok=True)
    rows: list[dict] = []
    wanted = [(name, sci, PER_CATALOG_SPECIES) for name, sci in CATALOG.items()]
    wanted += [("other", sci, PER_OTHER_SPECIES) for sci in OTHER_TREES]
    for label, sci, limit in wanted:
        found = list_photos(label, sci, limit)
        print(f"{sci}: {len(found)}")
        rows += found
        time.sleep(0.6)  # stay well under the API's one-request-per-second guidance

    def download(row: dict) -> bool:
        path = images / row["file"]
        if not path.exists():
            try:
                path.write_bytes(_open(row["url"]))
            except OSError:
                return False
        return True

    with ThreadPoolExecutor(12) as pool:
        ok = list(pool.map(download, rows))
    kept = [row for row, good in zip(rows, ok) if good]
    (data_dir / "species.json").write_text(json.dumps(kept, indent=1), encoding="utf-8")
    print(f"kept {len(kept)} of {len(rows)} photos")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
