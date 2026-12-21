from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db import SessionLocal
from app.main import app

TREE_PAYLOAD = {
    "species": "Rain Tree",
    "lat": 13.1335,
    "lng": 77.5675,
    "zone": "Test Grove",
    "candidates": [{"name": "Rain Tree", "confidence": 90}],
    "scan": {
        "girthCm": 120,
        "heightM": 9,
        "symptoms": [],
        "scores": {"leaf": 90, "trunk": 90, "crown": 90, "site": 90},
        "score": 90,
        "category": "Healthy",
        "photos": [],
    },
}


def _register(client: TestClient, usn: str) -> None:
    res = client.post(
        "/auth/register",
        json={"college_id": usn, "name": "Test Student", "password": "Password123!"},
    )
    assert res.status_code == 201, res.text


@pytest.fixture()
def created_tree_ids() -> Iterator[list[str]]:
    ids: list[str] = []
    yield ids
    db = SessionLocal()
    try:
        for tree_id in ids:
            db.execute(text("DELETE FROM trees WHERE id = :id"), {"id": tree_id})
        db.commit()
    finally:
        db.close()


def test_activity_requires_auth(client: TestClient) -> None:
    assert client.get("/me/activity").status_code == 401


def test_activity_adoption_and_release(created_tree_ids: list[str]) -> None:
    owner = TestClient(app)
    other = TestClient(app)
    _register(owner, "1TE26CS1150")
    _register(other, "1TE26IS1151")

    created = owner.post("/trees", json=TREE_PAYLOAD)
    assert created.status_code == 201, created.text
    tree_id = created.json()["id"]
    created_tree_ids.append(tree_id)

    assert owner.post(f"/trees/{tree_id}/adopt", json={"stewardName": "Owner"}).status_code == 200

    activity = owner.get("/me/activity").json()
    assert tree_id in activity["treesLogged"]
    assert tree_id in activity["treesAdopted"]
    assert activity["scanCount"] == 1
    assert activity["usn"]["branchName"] == "Computer Science & Engineering"
    assert activity["usn"]["batchYear"] == 2026

    # Another student can neither take over nor release this adoption.
    steal = other.post(f"/trees/{tree_id}/adopt", json={"stewardName": "Other"})
    assert steal.status_code == 409
    assert other.delete(f"/trees/{tree_id}/adopt").status_code == 403

    released = owner.delete(f"/trees/{tree_id}/adopt")
    assert released.status_code == 200
    assert released.json()["adoptedBy"] is None
    assert tree_id not in owner.get("/me/activity").json()["treesAdopted"]
    assert owner.delete(f"/trees/{tree_id}/adopt").status_code == 409


def test_student_login_creates_account_and_accepts_any_identity(client: TestClient) -> None:
    first = client.post(
        "/auth/student-login",
        json={"college_id": "1te26ece1152", "date_of_birth": "2006-04-17", "id_card_number": "A1"},
    )
    assert first.status_code == 200, first.text
    assert first.json()["college_id"] == "1TE26ECE1152"
    assert first.json()["role"] == "student"
    assert client.get("/auth/me").status_code == 200

    # DOB and ID card number are not verified yet, so different values still sign in.
    again = TestClient(app).post(
        "/auth/student-login",
        json={"college_id": "1TE26ECE1152", "date_of_birth": "2001-01-01", "id_card_number": "ZZ9"},
    )
    assert again.status_code == 200
    assert again.json()["id"] == first.json()["id"]


@pytest.mark.parametrize(
    "body",
    [
        {"college_id": "   ", "date_of_birth": "2006-04-17", "id_card_number": "A1"},
        {"college_id": "X" * 17, "date_of_birth": "2006-04-17", "id_card_number": "A1"},
        {"college_id": "1BY24CS308", "date_of_birth": "2006-02-30", "id_card_number": "A1"},
        {"college_id": "1BY24CS308", "date_of_birth": "2006-04-17", "id_card_number": "   "},
    ],
)
def test_student_login_rejects_bad_input(client: TestClient, body: dict[str, str]) -> None:
    assert client.post("/auth/student-login", json=body).status_code == 422


def test_student_login_accepts_any_usn_and_date(client: TestClient) -> None:
    # The 1TE26 prefix lets the fixture clean this account up; the rest is not a valid USN.
    res = client.post(
        "/auth/student-login",
        json={"college_id": "1te26 hello", "date_of_birth": "2999-01-01", "id_card_number": "?"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["college_id"] == "1TE26HELLO"
    assert client.get("/me/activity").status_code == 200


def test_student_login_refuses_admin_accounts(client: TestClient, admin_user) -> None:
    res = client.post(
        "/auth/student-login",
        json={
            "college_id": admin_user.college_id,
            "date_of_birth": "2000-01-01",
            "id_card_number": "X",
        },
    )
    assert res.status_code == 403
