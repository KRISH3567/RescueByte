"""FastAPI dependencies for authentication, 2-login RBAC, CSRF, revocation, and rate limiting."""

from dataclasses import dataclass
import hmac

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.clock import Clock, get_clock
from app.config import Settings, get_settings
from app.db.models import Organization, User
from app.db.session import get_db
from app.schemas.common import AppError
from app.services.auth_service import (
    SESSION_COOKIE_NAME,
    RateLimiter,
    decode_session_token,
    get_rate_limiter,
    is_session_revoked,
)


@dataclass
class AuthContext:
    user: User
    organization: Organization
    csrf_token: str
    sid: str


def get_app_settings() -> Settings:
    return get_settings()


def get_app_clock() -> Clock:
    return get_clock()


def get_limiter() -> RateLimiter:
    return get_rate_limiter()


def get_auth_context(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> AuthContext:
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    if not cookie_val:
        raise AppError(status_code=401, code="UNAUTHENTICATED", message="Sign in required.")
    payload = decode_session_token(cookie_val, settings)
    if not payload:
        raise AppError(status_code=401, code="SESSION_EXPIRED", message="Session expired or invalid.")
    sid = str(payload.get("sid", ""))
    if is_session_revoked(db, sid):
        raise AppError(status_code=401, code="SESSION_REVOKED", message="Session has been signed out.")
    user = db.get(User, int(payload["uid"]))
    if user is None or not user.is_active:
        raise AppError(status_code=401, code="UNAUTHENTICATED", message="Account inactive or missing.")
    if user.role == "VOLUNTEER":
        raise AppError(status_code=403, code="ROLE_RETIRED", message="Volunteer accounts are retired under v2.0.")
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise AppError(status_code=401, code="ORG_MISSING", message="Organization not found.")
    if org.verified_status == "SUSPENDED":
        raise AppError(status_code=403, code="ORG_SUSPENDED", message="Organization access is suspended.")
    return AuthContext(user=user, organization=org, csrf_token=str(payload["csrf"]), sid=sid)


def verify_csrf(
    request: Request,
    auth: AuthContext = Depends(get_auth_context),
) -> AuthContext:
    if request.method in ("POST", "PATCH", "PUT", "DELETE"):
        header_token = request.headers.get("X-CSRF-Token", "")
        if not header_token or not hmac.compare_digest(header_token, auth.csrf_token):
            raise AppError(
                status_code=403,
                code="CSRF_INVALID",
                message="Missing or invalid X-CSRF-Token header.",
            )
    return auth


def require_roles(*allowed_roles: str):
    def _dep(auth: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if auth.user.role not in allowed_roles:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_ROLE",
                message=f"Role {auth.user.role} is not permitted for this action.",
            )
        return auth

    return _dep


def require_roles_csrf(*allowed_roles: str):
    def _dep(auth: AuthContext = Depends(verify_csrf)) -> AuthContext:
        if auth.user.role not in allowed_roles:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_ROLE",
                message=f"Role {auth.user.role} is not permitted for this action.",
            )
        return auth

    return _dep


def require_login_role_csrf(*allowed_login_roles: str):
    """Enforce v2.0 strict 2-login access model ('donor' vs 'receiver' + 'admin')."""

    def _dep(auth: AuthContext = Depends(verify_csrf)) -> AuthContext:
        if auth.user.login_role not in allowed_login_roles:
            raise AppError(
                status_code=403,
                code="FORBIDDEN_LOGIN_ROLE",
                message=f"Login role '{auth.user.login_role}' is not permitted for this action.",
            )
        return auth

    return _dep


def require_verified_org(auth: AuthContext) -> None:
    if auth.organization.verified_status != "VERIFIED" or not auth.organization.is_verified:
        raise AppError(
            status_code=403,
            code="ORG_UNVERIFIED",
            message="Organization must be VERIFIED before performing this action.",
        )
