from __future__ import annotations

import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import AllowedStudent, CampusFeature, User, UserRole, utcnow
from app.rate_limit import rate_limiter
from app.security import _revoked_jtis, hash_password


@pytest.fixture(autouse=True)
def clean_auth_state():
    """Reset rate limiter, revoked tokens, and test users around each test."""
    rate_limiter.reset()
    _revoked_jtis.clear()
    settings.require_roster = False
    settings.cookie_secure = False

    db = SessionLocal()
    try:
        db.execute(
            text("DELETE FROM users WHERE college_id LIKE '1TD9%' OR college_id = '1TD24CS097' OR college_id = '1TD23IS045'")
        )
        db.execute(text("DELETE FROM allowed_students"))
        db.commit()
    finally:
        db.close()

    yield

    rate_limiter.reset()
    _revoked_jtis.clear()
    settings.require_roster = False
    db = SessionLocal()
    try:
        db.execute(
            text("DELETE FROM users WHERE college_id LIKE '1TD9%' OR college_id = '1TD24CS097' OR college_id = '1TD23IS045'")
        )
        db.execute(text("DELETE FROM allowed_students"))
        db.commit()
    finally:
        db.close()


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture()
def admin_user():
    db = SessionLocal()
    try:
        user = User(
            id=uuid.uuid4(),
            college_id="1TD99AD001",
            name="Test Admin",
            email="admin@bmsit.in",
            password_hash=hash_password("AdminSecret123!"),
            role=UserRole.admin,
            created_at=utcnow(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    finally:
        db.close()


@pytest.fixture()
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
