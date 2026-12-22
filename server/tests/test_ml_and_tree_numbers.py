from __future__ import annotations

import io
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import app
from app.ml import analyzer as analyzer_module
from app.ml.analyzer import ModelUnavailable
from app.ml.leaf_shape import measure_leaf
from tests.test_me_and_adoption import TREE_PAYLOAD, _register, created_tree_ids  # noqa: F401


def _photo(colour: tuple[int, int, int] = (60, 140, 50)) -> bytes:
    image = Image.new("RGB", (400, 400), (240, 240, 235))
    ImageDraw.Draw(image).ellipse((150, 60, 250, 340), fill=colour)
    out = io.BytesIO()
    image.save(out, "JPEG")
    return out.getvalue()


@pytest.fixture()
def student(client: TestClient) -> Iterator[TestClient]:
    _register(client, "1TE26CS1160")
    yield client


def test_analyze_requires_sign_in(client: TestClient) -> None:
    res = client.post("/ml/analyze", files={"leafFront": ("a.jpg", _photo(), "image/jpeg")})
    assert res.status_code == 401


def test_analyze_reads_the_photo(student: TestClient) -> None:
    def run(payload: bytes) -> dict:
        res = student.post("/ml/analyze", files={"leafFront": ("a.jpg", payload, "image/jpeg")})
        assert res.status_code == 200, res.text
        return res.json()

    green, brown = run(_photo()), run(_photo((120, 70, 30)))
    assert len(green["candidates"]) == 3
    confidences = [c["confidence"] for c in green["candidates"]]
    assert confidences == sorted(confidences, reverse=True)
    assert np.array(green["speciesHeat"]).shape == np.array(green["healthHeat"]).shape == (5, 5)
    assert 2.3 < green["leafShape"]["aspectRatio"] < 3.3
    assert green["leafColour"]["green"] > 0.9
    assert brown["diseasedProbability"] != green["diseasedProbability"]
    # The same photo always gives the same answer.
    assert run(_photo())["candidates"] == green["candidates"]


def test_analyze_rejects_a_file_that_is_not_an_image(student: TestClient) -> None:
    res = student.post("/ml/analyze", files={"leafFront": ("a.jpg", b"not a photo", "image/jpeg")})
    assert res.status_code == 422


def test_missing_model_is_reported_not_faked(
    student: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def missing() -> None:
        raise ModelUnavailable("gone")

    monkeypatch.setattr("app.routers.ml.get_analyzer", missing)
    res = student.post("/ml/analyze", files={"leafFront": ("a.jpg", _photo(), "image/jpeg")})
    assert res.status_code == 503


def test_leaf_filling_the_frame_has_no_shape() -> None:
    shape, colour = measure_leaf(Image.new("RGB", (300, 300), (60, 140, 50)))
    assert shape is None
    assert colour["green"] == 1.0


def test_model_card_reports_held_out_results(client: TestClient) -> None:
    card = client.get("/ml/model").json()
    assert card["version"] == analyzer_module.load_metrics()["version"]
    assert card["species"]["testPhotos"] > 100


def test_analysis_is_stored_with_the_scan(
    student: TestClient, created_tree_ids: list[str]  # noqa: F811
) -> None:
    heat = [[0.0, 1.0], [0.5, 0.25]]
    analysis = {
        "modelVersion": "test",
        "recognised": True,
        "otherConfidence": 3.0,
        "diseasedProbability": 0.2,
        "speciesHeat": heat,
        "healthHeat": heat,
    }
    payload = {**TREE_PAYLOAD, "scan": {**TREE_PAYLOAD["scan"], "analysis": analysis}}
    created = student.post("/trees", json=payload).json()
    created_tree_ids.append(created["id"])
    assert student.get(f"/trees/{created['id']}").json()["scans"][0]["analysis"] == analysis


def test_simultaneous_saves_get_different_tree_numbers(
    client: TestClient, created_tree_ids: list[str]  # noqa: F811
) -> None:
    _register(client, "1TE26CS1161")
    cookies = dict(client.cookies)

    def save(_: int) -> tuple[int, str]:
        with TestClient(app, cookies=cookies) as own:
            res = own.post("/trees", json=TREE_PAYLOAD)
            return res.status_code, res.json().get("id", "")

    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(save, range(16)))
    created_tree_ids.extend(tree_id for _, tree_id in results if tree_id)
    assert [code for code, _ in results] == [201] * 16
    assert len({tree_id for _, tree_id in results}) == 16
