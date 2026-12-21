"""The signed-in student's own contributions, for the dashboard."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models import Scan, StewardshipEntry, Tree, User
from app.usn import USN_BRANCHES, USN_PATTERN

router = APIRouter(prefix="/me", tags=["me"])

RECENT_LIMIT = 12


def _usn_profile(college_id: str) -> dict[str, Any] | None:
    m = USN_PATTERN.fullmatch(college_id)
    if not m:
        return None
    college, year, branch, roll = m.groups()
    return {
        "college": college,
        "batchYear": 2000 + int(year),
        "branchCode": branch,
        "branchName": USN_BRANCHES[branch],
        "roll": int(roll),
    }


@router.get("/activity")
def my_activity(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    logged = db.scalars(
        select(Tree.id).where(Tree.created_by == user.id).order_by(Tree.created_at)
    ).all()
    adopted = db.scalars(
        select(Tree.id).where(Tree.adopted_by_user_id == user.id).order_by(Tree.id)
    ).all()
    scans = db.execute(
        select(Scan.tree_id, Scan.date, Scan.score, Scan.category)
        .where(Scan.user_id == user.id)
        .order_by(Scan.date.desc())
    ).all()
    care = db.execute(
        select(StewardshipEntry.tree_id, StewardshipEntry.date, StewardshipEntry.action_type)
        .where(StewardshipEntry.user_id == user.id)
        .order_by(StewardshipEntry.date.desc())
    ).all()

    recent: list[dict[str, Any]] = [
        {
            "kind": "scan",
            "treeId": tree_id,
            "date": date.isoformat(),
            "detail": f"{category.value} · {score}/100",
        }
        for tree_id, date, score, category in scans
    ] + [
        {"kind": "care", "treeId": tree_id, "date": date, "detail": action}
        for tree_id, date, action in care
    ]
    recent.sort(key=lambda item: item["date"], reverse=True)

    return {
        "usn": _usn_profile(user.college_id),
        "treesLogged": list(logged),
        "treesAdopted": list(adopted),
        "treesScanned": sorted({row[0] for row in scans}),
        "scanCount": len(scans),
        "careCount": len(care),
        "recent": recent[:RECENT_LIMIT],
    }
