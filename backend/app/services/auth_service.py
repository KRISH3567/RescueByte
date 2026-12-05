"""Cookie sessions, CSRF tokens, Argon2 verification, revocation, and bounded rate limiting."""

from collections import defaultdict, deque
from datetime import datetime, timedelta
import hashlib
import hmac
import secrets
from threading import Lock
import time

from fastapi import Request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import UsedNonce, User
from app.db.seed import verify_password
from app.schemas.common import AppError

SESSION_COOKIE_NAME = "rescuebyte_session"
SESSION_MAX_AGE_SECONDS = 60 * 60 * 12


def get_client_ip(request: Request, settings: Settings) -> str:
    """Resolve client IP safely across local Next.js rewrite proxy or trusted upstream proxy."""
    peer = request.client.host if request.client else "local"
    if peer in ("127.0.0.1", "::1") or settings.trust_proxy_headers:
        xff = request.headers.get("X-Forwarded-For", "").strip()
        if xff:
            # Rightmost non-loopback proxy-appended IP cannot be trivially forged by client headers.
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                return parts[-1][:64]
    return peer[:64]


class RateLimiter:
    """Bounded in-memory per-key sliding-window rate limiter."""

    def __init__(self, max_keys: int = 10_000) -> None:
        self._lock = Lock()
        self._max_keys = max_keys
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, *, limit: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            if key not in self._buckets and len(self._buckets) >= self._max_keys:
                # Evict oldest bucket synchronously to keep memory bounded under high-cardinality attacks.
                self._buckets.pop(next(iter(self._buckets)))
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                raise AppError(
                    status_code=429,
                    code="RATE_LIMITED",
                    message=f"Too many requests; retry within {window_seconds}s.",
                )
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


_rate_limiter = RateLimiter()


def get_rate_limiter() -> RateLimiter:
    return _rate_limiter


def _serializer(settings: Settings) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(settings.session_secret, salt="rescuebyte-session-v1")


def create_session_token(user_id: int, settings: Settings) -> tuple[str, str]:
    """Return (signed_cookie_value, csrf_token)."""
    sid = secrets.token_urlsafe(16)
    csrf_token = hmac.new(
        settings.session_secret.encode("utf-8"),
        f"{user_id}:{sid}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    payload = {"uid": user_id, "sid": sid, "csrf": csrf_token}
    return _serializer(settings).dumps(payload), csrf_token


def decode_session_token(token: str, settings: Settings) -> dict[str, object] | None:
    try:
        data = _serializer(settings).loads(token, max_age=SESSION_MAX_AGE_SECONDS)
        if isinstance(data, dict) and "uid" in data and "csrf" in data and "sid" in data:
            return data
    except (BadSignature, SignatureExpired):
        return None
    return None


def _revoked_nonce_key(sid: str) -> str:
    return f"revoked_sid:{sid}"


def is_session_revoked(db: Session, sid: str) -> bool:
    if not sid:
        return True
    row_id = db.scalar(select(UsedNonce.id).where(UsedNonce.nonce == _revoked_nonce_key(sid)).limit(1))
    return row_id is not None


def revoke_session_token(db: Session, *, sid: str, now: datetime) -> None:
    if not sid:
        return
    try:
        db.add(
            UsedNonce(
                nonce=_revoked_nonce_key(sid),
                purpose="revoked_session",
                rescue_pass_id=None,
                expires_at=now + timedelta(seconds=SESSION_MAX_AGE_SECONDS),
                consumed_at=now,
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None or not user.is_active or not verify_password(user.password_hash, password):
        raise AppError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )
    return user
