"""BMSIT&M University Seat Number (USN) rules.

Shape: <college code><admission year><branch code><roll number>, e.g. 1BY24CS308.
Keep in sync with src/lib/usn.ts: both sides must accept exactly the same set.
"""

from __future__ import annotations

import re

USN_COLLEGE_CODES = ("1BY", "1TD", "1TE")
USN_YEARS = ("24", "25", "26")

USN_BRANCHES: dict[str, str] = {
    "CS": "Computer Science & Engineering",
    "CSE": "Computer Science & Engineering",
    "IS": "Information Science & Engineering",
    "ISE": "Information Science & Engineering",
    "EC": "Electronics & Communication Engineering",
    "ECE": "Electronics & Communication Engineering",
    "EE": "Electrical & Electronics Engineering",
    "EEE": "Electrical & Electronics Engineering",
    "ET": "Electronics & Telecommunication Engineering",
    "ETE": "Electronics & Telecommunication Engineering",
    "TE": "Electronics & Telecommunication Engineering",
    "ME": "Mechanical Engineering",
    "MECH": "Mechanical Engineering",
    "CV": "Civil Engineering",
    "CIV": "Civil Engineering",
    "AI": "Artificial Intelligence & Machine Learning",
    "AIML": "Artificial Intelligence & Machine Learning",
    "AD": "Artificial Intelligence & Data Science",
    "CB": "Computer Science & Business Systems",
    "CSBS": "Computer Science & Business Systems",
    "CD": "Computer Science & Engineering (Data Science)",
    "CI": "Computer Science & Engineering (AI & ML)",
    "CY": "Computer Science & Engineering (Cyber Security)",
    "IC": "Computer Science & Engineering (IoT & Cyber Security)",
}

USN_MAX_ROLL = 1200
USN_HINT = "1BY24CS308"

_branches = "|".join(sorted(USN_BRANCHES, key=len, reverse=True))

# Roll number: three digits 001-999, or four digits 1000-1200.
USN_PATTERN = re.compile(
    rf"({'|'.join(USN_COLLEGE_CODES)})({'|'.join(USN_YEARS)})({_branches})((?!000)\d{{3}}|1[01]\d{{2}}|1200)"
)


def normalize_usn(value: str) -> str:
    return re.sub(r"\s+", "", value).upper()


def is_valid_usn(value: str) -> bool:
    return USN_PATTERN.fullmatch(normalize_usn(value)) is not None
