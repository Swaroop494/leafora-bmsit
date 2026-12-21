from __future__ import annotations

import secrets
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.deps import get_client_ip, get_current_user
from app.models import AllowedStudent, User, UserRole, utcnow
from app.rate_limit import rate_limiter
from app.schemas import LoginRequest, RegisterRequest, StudentLoginRequest, UserResponse
from app.security import (
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    revoke_token,
    set_auth_cookies,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

LOGIN_LIMIT = 5
LOGIN_WINDOW_SECONDS = 15 * 60
REGISTER_LIMIT = 10
REGISTER_WINDOW_SECONDS = 15 * 60
STUDENT_LOGIN_LIMIT = 10
STUDENT_LOGIN_IP_LIMIT = 300

# Precomputed dummy hash to mitigate timing differences when a College ID does not exist.
_DUMMY_HASH = hash_password("leafora-dummy-timing-shield")


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> UserResponse:
    ip = get_client_ip(request)
    allowed, retry_after = rate_limiter.check_and_record(
        f"register:ip:{ip}", REGISTER_LIMIT, REGISTER_WINDOW_SECONDS
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many registration attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    if settings.require_roster:
        roster_entry = db.get(AllowedStudent, payload.college_id)
        if not roster_entry:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="College ID is not on the approved student roster.",
            )

    existing = db.scalar(select(User).where(User.college_id == payload.college_id))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This College ID is already registered.",
        )

    now = utcnow()
    user = User(
        id=uuid.uuid4(),
        college_id=payload.college_id,
        name=payload.name,
        email=str(payload.email) if payload.email else None,
        password_hash=hash_password(payload.password),
        role=UserRole.student,
        created_at=now,
        last_login=now,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    access = create_access_token(user.id, user.college_id, user.role.value)
    refresh = create_refresh_token(user.id, user.college_id, user.role.value)
    set_auth_cookies(response, access, refresh)
    return UserResponse.model_validate(user)


@router.post("/student-login", response_model=UserResponse)
def student_login(
    payload: StudentLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> UserResponse:
    """Sign a student in with USN, date of birth and ID card number.

    The account is created on first sign-in. DOB and ID card number are recorded but not yet
    checked against college records, so any values are accepted.
    """
    # A whole classroom shares one campus NAT address, so the tight limit is per IP + USN and
    # the per-IP cap is only a loose backstop.
    ip = get_client_ip(request)
    usn_key = f"student-login:ip-usn:{ip}:{payload.college_id}"
    ip_key = f"student-login:ip:{ip}"
    usn_limited, usn_retry = rate_limiter.is_limited(
        usn_key, STUDENT_LOGIN_LIMIT, LOGIN_WINDOW_SECONDS
    )
    ip_limited, ip_retry = rate_limiter.is_limited(
        ip_key, STUDENT_LOGIN_IP_LIMIT, LOGIN_WINDOW_SECONDS
    )
    if usn_limited or ip_limited:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many sign-in attempts. Please wait a few minutes and try again.",
            headers={"Retry-After": str(max(usn_retry, ip_retry))},
        )
    rate_limiter.record(usn_key)
    rate_limiter.record(ip_key)

    if settings.require_roster and not db.get(AllowedStudent, payload.college_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This USN is not on the approved student roster.",
        )

    now = utcnow()
    user = db.scalar(select(User).where(User.college_id == payload.college_id))
    if user is None:
        user = User(
            id=uuid.uuid4(),
            college_id=payload.college_id,
            name=payload.college_id,
            # Students never use a password; store an unguessable hash so password login stays shut.
            password_hash=hash_password(secrets.token_urlsafe(32)),
            role=UserRole.student,
            created_at=now,
        )
        db.add(user)
    elif user.role == UserRole.admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff accounts sign in with a password.",
        )

    # The first values given are kept so they can be checked against college records later;
    # until then, sign-in does not compare them.
    if user.date_of_birth is None:
        user.date_of_birth = payload.date_of_birth
    if user.id_card_number is None:
        user.id_card_number = payload.id_card_number
    user.last_login = now
    db.commit()
    db.refresh(user)

    access = create_access_token(user.id, user.college_id, user.role.value)
    refresh = create_refresh_token(user.id, user.college_id, user.role.value)
    set_auth_cookies(response, access, refresh)
    return UserResponse.model_validate(user)


@router.post("/login", response_model=UserResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> UserResponse:
    ip = get_client_ip(request)
    ip_key = f"login:ip:{ip}"
    cid_key = f"login:cid:{payload.college_id}"

    ip_limited, ip_retry = rate_limiter.is_limited(ip_key, LOGIN_LIMIT, LOGIN_WINDOW_SECONDS)
    cid_limited, cid_retry = rate_limiter.is_limited(cid_key, LOGIN_LIMIT, LOGIN_WINDOW_SECONDS)
    if ip_limited or cid_limited:
        retry_after = max(ip_retry, cid_retry)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please wait 15 minutes and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.scalar(select(User).where(User.college_id == payload.college_id))
    password_ok = verify_password(payload.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not password_ok:
        rate_limiter.record(ip_key)
        rate_limiter.record(cid_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid College ID or password.",
        )

    # Only this account's failures are forgiven: clearing the IP's too would let someone reset
    # the limit between guesses by signing in to an account of their own.
    rate_limiter.clear_key(cid_key)

    user.last_login = utcnow()
    db.commit()
    db.refresh(user)

    access = create_access_token(user.id, user.college_id, user.role.value)
    refresh = create_refresh_token(user.id, user.college_id, user.role.value)
    set_auth_cookies(response, access, refresh)
    return UserResponse.model_validate(user)


@router.post("/logout")
def logout(request: Request, response: Response) -> dict[str, bool]:
    revoke_token(request.cookies.get(settings.refresh_cookie_name))
    revoke_token(request.cookies.get(settings.access_cookie_name))
    clear_auth_cookies(response)
    return {"ok": True}


@router.post("/refresh", response_model=UserResponse)
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> UserResponse:
    token = request.cookies.get(settings.refresh_cookie_name)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing.",
        )
    payload = decode_token(token, expected_type="refresh")
    if not payload or "sub" not in payload:
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
        )
    try:
        user_id = uuid.UUID(payload["sub"])
    except ValueError as exc:
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        ) from exc

    user = db.get(User, user_id)
    if not user:
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )

    revoke_token(token)
    access = create_access_token(user.id, user.college_id, user.role.value)
    new_refresh = create_refresh_token(user.id, user.college_id, user.role.value)
    set_auth_cookies(response, access, new_refresh)
    return UserResponse.model_validate(user)


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(user)
