"""Bootstrap the first admin user from environment variables.

Usage:
    ADMIN_COLLEGE_ID=1TD24CS001 ADMIN_PASSWORD=... python -m scripts.bootstrap_admin
"""

from __future__ import annotations

import os
import sys
import uuid

from sqlalchemy import select

from app.db import SessionLocal
from app.models import User, UserRole, utcnow
from app.schemas import normalize_college_id
from app.security import hash_password


def bootstrap_admin() -> None:
    raw_id = os.getenv("ADMIN_COLLEGE_ID", "").strip()
    password = os.getenv("ADMIN_PASSWORD", "")
    name = os.getenv("ADMIN_NAME", "Campus Administrator").strip() or "Campus Administrator"

    if not raw_id or not password:
        print(
            "ERROR: ADMIN_COLLEGE_ID and ADMIN_PASSWORD environment variables are required.",
            file=sys.stderr,
        )
        sys.exit(1)

    try:
        college_id = normalize_college_id(raw_id)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)

    if len(password) < 8:
        print("ERROR: ADMIN_PASSWORD must be at least 8 characters.", file=sys.stderr)
        sys.exit(1)

    db = SessionLocal()
    try:
        existing = db.scalar(select(User).where(User.college_id == college_id))
        if existing:
            existing.name = name
            existing.role = UserRole.admin
            existing.password_hash = hash_password(password)
            db.commit()
            print(f"Updated existing admin user: {college_id} ({name})")
        else:
            admin = User(
                id=uuid.uuid4(),
                college_id=college_id,
                name=name,
                email=None,
                password_hash=hash_password(password),
                role=UserRole.admin,
                created_at=utcnow(),
            )
            db.add(admin)
            db.commit()
            print(f"Created admin user: {college_id} ({name})")
    finally:
        db.close()


if __name__ == "__main__":
    bootstrap_admin()
