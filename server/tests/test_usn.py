"""Pure USN rule tests: no database or app imports, so they run anywhere."""

from __future__ import annotations

import pytest

from app.usn import is_valid_usn

VALID = [
    "1BY24CS308",
    "1TD24CS097",
    "1TE26ECE1200",
    "1BY25IS001",
    "1TD26ME999",
    "1BY24CSE1000",
    "1TE25AIML1150",
    "1by24cs308",
    " 1BY24 CS308 ",
]

INVALID = [
    "",
    "1BY23CS308",
    "1BY27CS308",
    "1XX24CS308",
    "1BM24CS308",
    "1BY24XY308",
    "1BY24CS000",
    "1BY24CS08",
    "1BY24CS0308",
    "1BY24CS1201",
    "1BY24CS1300",
    "1BY24CS12000",
    "1BY24308",
    "1BY24CS",
]


@pytest.mark.parametrize("usn", VALID)
def test_valid_usns(usn: str) -> None:
    assert is_valid_usn(usn)


@pytest.mark.parametrize("usn", INVALID)
def test_invalid_usns(usn: str) -> None:
    assert not is_valid_usn(usn)
