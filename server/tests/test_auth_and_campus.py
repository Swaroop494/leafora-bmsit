from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.models import AllowedStudent


def test_health(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


@pytest.mark.parametrize(
    "bad_id",
    [
        "24CS097",
        "1TD24CS97",
        "1BM24CS097",
        "1XX24CS308",
        "1BY23CS308",
        "1BY27CS308",
        "1TD24C097",
        "1BY24XY308",
        "1BY24CS000",
        "1BY24CS0308",
        "1BY24CS1201",
        "1TD2ACS097",
        "invalid",
    ],
)
def test_register_rejects_malformed_college_id(client: TestClient, bad_id: str) -> None:
    res = client.post(
        "/auth/register",
        json={
            "college_id": bad_id,
            "name": "Student Test",
            "password": "Password123!",
        },
    )
    assert res.status_code == 422
    assert "1BY24CS308" in res.text


@pytest.mark.parametrize(
    ("raw_id", "stored_id"),
    [
        ("1te26ece1200", "1TE26ECE1200"),
        ("1TE25ME1001", "1TE25ME1001"),
        ("1te24cs1199", "1TE24CS1199"),
    ],
)
def test_register_accepts_bmsit_usn_variants(
    client: TestClient, raw_id: str, stored_id: str
) -> None:
    res = client.post(
        "/auth/register",
        json={"college_id": raw_id, "name": "Student Test", "password": "Password123!"},
    )
    assert res.status_code == 201, res.text
    assert res.json()["college_id"] == stored_id


def test_register_login_refresh_logout_flow(client: TestClient) -> None:
    # Lowercase input must be accepted and stored uppercase
    reg = client.post(
        "/auth/register",
        json={
            "college_id": "1te26cs1097",
            "name": "Aarav Sharma",
            "password": "Password123!",
            "email": "aarav@bmsit.in",
        },
    )
    assert reg.status_code == 201, reg.text
    body = reg.json()
    assert body["college_id"] == "1TE26CS1097"
    assert body["role"] == "student"
    assert settings.access_cookie_name in client.cookies
    assert settings.refresh_cookie_name in client.cookies

    # Duplicate College ID rejected with 409
    dup = client.post(
        "/auth/register",
        json={
            "college_id": "1TE26CS1097",
            "name": "Duplicate User",
            "password": "Password123!",
        },
    )
    assert dup.status_code == 409

    # /auth/me works with access cookie
    me = client.get("/auth/me")
    assert me.status_code == 200
    assert me.json()["college_id"] == "1TE26CS1097"

    # Refresh rotates tokens and keeps session active
    ref = client.post("/auth/refresh")
    assert ref.status_code == 200
    assert ref.json()["college_id"] == "1TE26CS1097"

    # Logout clears session and invalidates refresh token
    old_refresh = client.cookies.get(settings.refresh_cookie_name)
    out = client.post("/auth/logout")
    assert out.status_code == 200
    assert client.get("/auth/me").status_code == 401

    # Reusing revoked refresh token must fail
    if old_refresh:
        client.cookies.set(settings.refresh_cookie_name, old_refresh)
        assert client.post("/auth/refresh").status_code == 401
        client.cookies.clear()

    # Login with valid credentials works
    login_ok = client.post(
        "/auth/login",
        json={"college_id": "1te26cs1097", "password": "Password123!"},
    )
    assert login_ok.status_code == 200
    assert login_ok.json()["college_id"] == "1TE26CS1097"
    assert client.get("/auth/me").status_code == 200


def test_login_errors_do_not_reveal_user_existence(client: TestClient) -> None:
    client.post(
        "/auth/register",
        json={
            "college_id": "1TE26IS1145",
            "name": "Diya Nair",
            "password": "Password123!",
        },
    )
    client.post("/auth/logout")

    wrong_pw = client.post(
        "/auth/login",
        json={"college_id": "1TE26IS1145", "password": "WrongPassword999"},
    )
    unknown_id = client.post(
        "/auth/login",
        json={"college_id": "1TE26EC1123", "password": "WrongPassword999"},
    )
    assert wrong_pw.status_code == 401
    assert unknown_id.status_code == 401
    assert wrong_pw.json()["detail"] == unknown_id.json()["detail"]


def test_login_rate_limit(client: TestClient) -> None:
    for _ in range(5):
        res = client.post(
            "/auth/login",
            json={"college_id": "1TE26CS1001", "password": "BadPassword123"},
        )
        assert res.status_code == 401

    sixth = client.post(
        "/auth/login",
        json={"college_id": "1TE26CS1001", "password": "BadPassword123"},
    )
    assert sixth.status_code == 429
    assert "Retry-After" in sixth.headers


def test_successful_login_does_not_consume_rate_limit(client: TestClient) -> None:
    creds = {"college_id": "1TE26CS1011", "password": "Password123!"}
    client.post("/auth/register", json={**creds, "name": "Rate Limit Student"})
    client.post("/auth/logout")

    for _ in range(6):
        ok = client.post("/auth/login", json=creds)
        assert ok.status_code == 200
        client.post("/auth/logout")


def test_password_login_requires_a_password(client: TestClient, admin_user) -> None:
    res = client.post("/auth/login", json={"college_id": admin_user.college_id})
    assert res.status_code == 422


def test_roster_enforcement_flag(client: TestClient, db_session) -> None:
    settings.require_roster = True
    blocked = client.post(
        "/auth/register",
        json={
            "college_id": "1TE26CS1010",
            "name": "Not On Roster",
            "password": "Password123!",
        },
    )
    assert blocked.status_code == 403

    db_session.add(AllowedStudent(college_id="1TE26CS1010", name="On Roster"))
    db_session.commit()

    allowed = client.post(
        "/auth/register",
        json={
            "college_id": "1TE26CS1010",
            "name": "On Roster",
            "password": "Password123!",
        },
    )
    assert allowed.status_code == 201


def test_admin_role_checks_on_campus_endpoints(client: TestClient, admin_user) -> None:
    # Unauthenticated -> 401
    assert client.get("/admin/campus").status_code == 401
    assert (
        client.put("/campus/features", json={"type": "FeatureCollection", "features": []}).status_code
        == 401
    )

    # Student -> 403
    reg = client.post(
        "/auth/register",
        json={
            "college_id": "1TE26CS1022",
            "name": "Regular Student",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    assert client.get("/admin/campus").status_code == 403
    assert (
        client.put("/campus/features", json={"type": "FeatureCollection", "features": []}).status_code
        == 403
    )
    assert client.post("/campus/features/reset").status_code == 403

    # Admin -> 200
    client.post("/auth/logout")
    login_admin = client.post(
        "/auth/login",
        json={"college_id": admin_user.college_id, "password": "AdminSecret123!"},
    )
    assert login_admin.status_code == 200
    assert login_admin.json()["role"] == "admin"

    admin_state = client.get("/admin/campus")
    assert admin_state.status_code == 200
    assert admin_state.json()["admin"] == admin_user.college_id

    meta = client.get("/campus/meta")
    assert meta.status_code == 200
    assert meta.json()["bbox"] is not None


def test_admin_can_add_building_and_reset_to_osm(client: TestClient, admin_user) -> None:
    login_admin = client.post(
        "/auth/login",
        json={"college_id": admin_user.college_id, "password": "AdminSecret123!"},
    )
    assert login_admin.status_code == 200

    before = client.get("/campus/features").json()
    orig_count = len(before["features"])
    assert orig_count > 0

    custom_building = {
        "type": "Feature",
        "geometry": {
            "type": "Polygon",
            "coordinates": [
                [
                    [77.5678, 13.1335],
                    [77.5680, 13.1335],
                    [77.5680, 13.1337],
                    [77.5678, 13.1337],
                    [77.5678, 13.1335],
                ]
            ],
        },
        "properties": {
            "kind": "building",
            "layer": "building",
            "name": "Innovation Lab Annex",
        },
    }

    saved = client.put(
        "/campus/features",
        json={
            "type": "FeatureCollection",
            "features": [*before["features"], custom_building],
        },
    )
    assert saved.status_code == 200
    after_names = [f["properties"].get("name") for f in saved.json()["features"]]
    assert "Innovation Lab Annex" in after_names

    reloaded = client.get("/campus/features").json()
    assert any(
        f["properties"].get("name") == "Innovation Lab Annex"
        and f["properties"].get("source") == "manual"
        for f in reloaded["features"]
    )

    reset = client.post("/campus/features/reset")
    assert reset.status_code == 200
    assert len(reset.json()["features"]) == orig_count
    assert all(f["properties"].get("source") == "osm" for f in reset.json()["features"])


def test_campus_sectors_and_tree_sector_assignment(client: TestClient) -> None:
    fc = client.get("/campus/features").json()
    sectors = [f for f in fc["features"] if f["properties"].get("layer") == "sector"]
    names = sorted(f["properties"].get("name") for f in sectors)
    assert len(sectors) >= 4
    assert names[0] == "Sector A"
    assert names[1] == "Sector B"

    meta = client.get("/campus/meta").json()
    assert "Sector A" in meta["zones"]

