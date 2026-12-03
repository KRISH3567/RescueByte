"""Authentication routes: login, logout, session introspection, and demo-only role switch."""

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_clock,
    get_app_settings,
    get_auth_context,
    get_limiter,
    verify_csrf,
)
from app.clock import Clock
from app.config import Settings
from app.db.models import Organization, User
from app.db.session import get_db
from app.schemas.auth import AuthMeOut, DemoSwitchRequest, LoginRequest, OrganizationOut, UserOut
from app.schemas.common import AppError
from app.services.auth_service import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE_SECONDS,
    RateLimiter,
    authenticate_user,
    create_session_token,
    decode_session_token,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _build_auth_me(
    user: User,
    org: Organization,
    csrf_token: str,
    settings: Settings,
    clock: Clock,
) -> AuthMeOut:
    return AuthMeOut(
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
        csrf_token=csrf_token,
        demo_mode=settings.demo_mode,
        server_time_utc=clock.now(),
        clock_offset_minutes=clock.offset_minutes(),
        display_timezone=settings.display_timezone,
    )


def _set_session_cookie(response: Response, cookie_val: str, settings: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=cookie_val,
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        samesite="lax",
        secure=settings.app_env == "production",
        path="/",
    )


@router.post("/login", response_model=AuthMeOut)
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    client_ip = request.client.host if request.client else "local"
    limiter.check(f"login:{client_ip}", limit=20, window_seconds=60)
    user = authenticate_user(db, body.email, body.password)
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise AppError(status_code=500, code="ORG_MISSING", message="Organization missing.")
    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


@router.post("/demo-switch", response_model=AuthMeOut)
def demo_switch(
    body: DemoSwitchRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> AuthMeOut:
    if not settings.demo_mode:
        raise AppError(status_code=403, code="DEMO_DISABLED", message="Role switcher is allowed only in demo mode.")
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user is None or not user.is_active:
        raise AppError(status_code=404, code="USER_NOT_FOUND", message="Demo account not found.")
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise AppError(status_code=500, code="ORG_MISSING", message="Organization missing.")
    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


@router.post("/logout")
def logout(
    response: Response,
    _auth: AuthContext = Depends(verify_csrf),
) -> dict[str, bool]:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me", response_model=AuthMeOut)
def me(
    auth: AuthContext = Depends(get_auth_context),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> AuthMeOut:
    return _build_auth_me(auth.user, auth.organization, auth.csrf_token, settings, clock)


@router.get("/session")
def session_status(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    """Non-throwing session probe for browser hydration (avoids 401 console noise on /login)."""
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    if not cookie_val:
        return {"authenticated": False, "demo_mode": settings.demo_mode, "session": None}
    payload = decode_session_token(cookie_val, settings)
    if not payload:
        return {"authenticated": False, "demo_mode": settings.demo_mode, "session": None}
    user = db.get(User, int(payload["uid"]))
    if user is None or not user.is_active:
        return {"authenticated": False, "demo_mode": settings.demo_mode, "session": None}
    org = db.get(Organization, user.organization_id)
    if org is None:
        return {"authenticated": False, "demo_mode": settings.demo_mode, "session": None}
    me_out = _build_auth_me(user, org, str(payload["csrf"]), settings, clock)
    return {"authenticated": True, "demo_mode": settings.demo_mode, "session": me_out.model_dump()}
