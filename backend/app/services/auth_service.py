"""Cookie sessions, CSRF tokens, Argon2 verification, and sliding-window rate limiting."""

from collections import defaultdict, deque
import hashlib
import hmac
import secrets
from threading import Lock
import time

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import User
from app.db.seed import verify_password
from app.schemas.common import AppError

SESSION_COOKIE_NAME = "rescuebyte_session"
SESSION_MAX_AGE_SECONDS = 60 * 60 * 12


class RateLimiter:
    """In-memory per-key sliding-window rate limiter for single-process MVP."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, *, limit: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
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
        if isinstance(data, dict) and "uid" in data and "csrf" in data:
            return data
    except (BadSignature, SignatureExpired):
        return None
    return None


def authenticate_user(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None or not user.is_active or not verify_password(user.password_hash, password):
        raise AppError(
            status_code=401,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )
    return user
