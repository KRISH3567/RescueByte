"""Authentication routes: login, logout, session introspection, and demo-only role switch."""

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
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
from app.db.models import AuditEvent, Organization, User
from app.db.seed import hash_password
from app.db.session import get_db
from app.schemas.auth import (
    AuthMeOut,
    DemoSwitchRequest,
    DonorRegisterRequest,
    LoginRequest,
    NgoRegisterRequest,
    OrganizationOut,
    UserOut,
    VolunteerRegisterRequest,
)
from app.schemas.common import AppError
from app.services.email_service import dispatch_owner_email_sync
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


@router.post("/register-donor", response_model=AuthMeOut)
def register_donor(
    body: DonorRegisterRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    client_ip = request.client.host if request.client else "local"
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    now = clock.now()
    org = Organization(
        name=body.shop_name.strip(),
        org_type="DONOR",
        verified_status="VERIFIED",
        fssai_number=body.proof_reference.strip()[:32],
        accepted_diet_types=["vegetarian", "vegan", "egg", "non-vegetarian"],
        capacity_kg=0.0,
        operating_hours_json={"open": "06:00", "close": "23:30"},
        address=body.address.strip(),
        area_hint=body.area_hint.strip(),
        latitude=body.latitude,
        longitude=body.longitude,
        is_demo=False,
        created_at=now,
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=clean_email,
        full_name=body.full_name.strip(),
        role="DONOR",
        password_hash=hash_password(body.password),
        is_active=True,
        created_at=now,
    )
    db.add(user)
    db.flush()

    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=user.id,
            actor_role="DONOR",
            action="DONOR_SELF_REGISTERED",
            old_state=None,
            new_state="VERIFIED",
            reason=f"Verified shop registration: {org.name} ({body.proof_reference.strip()})",
            metadata_json={"organization_id": org.id, "area_hint": org.area_hint},
            created_at=now,
        )
    )
    db.commit()
    db.refresh(org)
    db.refresh(user)

    background_tasks.add_task(
        dispatch_owner_email_sync,
        subject=f"[RescueByte] New Verified Shop/Donor: {org.name}",
        body=f"Shop/Donor: {org.name}\nContact: {user.full_name} <{user.email}>\nArea: {org.area_hint}\nAddress: {org.address}\nProof Ref: {body.proof_reference.strip()}",
        reply_to=user.email,
        settings=settings,
    )

    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


@router.post("/register-volunteer", response_model=AuthMeOut)
def register_volunteer(
    body: VolunteerRegisterRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    client_ip = request.client.host if request.client else "local"
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    if body.ngo_org_id is not None:
        ngo = db.get(Organization, body.ngo_org_id)
        if ngo is None or ngo.org_type != "NGO" or ngo.verified_status != "VERIFIED":
            raise AppError(status_code=422, code="INVALID_NGO", message="Selected NGO is not active.")
    else:
        ngo = db.scalar(
            select(Organization)
            .where(Organization.org_type == "NGO", Organization.verified_status == "VERIFIED")
            .order_by(Organization.id.asc())
            .limit(1)
        )
        if ngo is None:
            raise AppError(status_code=404, code="NO_VERIFIED_NGO", message="No verified NGO is currently available.")

    now = clock.now()
    user = User(
        organization_id=ngo.id,
        email=clean_email,
        full_name=body.full_name.strip(),
        role="VOLUNTEER",
        password_hash=hash_password(body.password),
        is_active=True,
        created_at=now,
    )
    db.add(user)
    db.flush()

    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=user.id,
            actor_role="VOLUNTEER",
            action="VOLUNTEER_SELF_REGISTERED",
            old_state=None,
            new_state="ACTIVE",
            reason=f"Volunteer joined {ngo.name}",
            metadata_json={"ngo_org_id": ngo.id, "ngo_name": ngo.name},
            created_at=now,
        )
    )
    db.commit()
    db.refresh(user)

    background_tasks.add_task(
        dispatch_owner_email_sync,
        subject=f"[RescueByte] New Volunteer Registered: {user.full_name}",
        body=f"Volunteer: {user.full_name} <{user.email}>\nAssigned NGO Hub: {ngo.name} ({ngo.area_hint})",
        reply_to=user.email,
        settings=settings,
    )

    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, ngo, csrf_token, settings, clock)


@router.post("/register-ngo", response_model=AuthMeOut)
def register_ngo(
    body: NgoRegisterRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    client_ip = request.client.host if request.client else "local"
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    now = clock.now()
    org = Organization(
        name=body.ngo_name.strip(),
        org_type="NGO",
        verified_status="VERIFIED",
        fssai_number=body.registration_ref.strip()[:32],
        accepted_diet_types=["vegetarian", "vegan", "egg", "non-vegetarian"],
        capacity_kg=body.capacity_kg,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address=body.address.strip(),
        area_hint=body.area_hint.strip(),
        latitude=body.latitude,
        longitude=body.longitude,
        is_demo=False,
        created_at=now,
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=clean_email,
        full_name=body.full_name.strip(),
        role="NGO_COORDINATOR",
        password_hash=hash_password(body.password),
        is_active=True,
        created_at=now,
    )
    db.add(user)
    db.flush()

    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=user.id,
            actor_role="NGO_COORDINATOR",
            action="NGO_SELF_REGISTERED",
            old_state=None,
            new_state="VERIFIED",
            reason=f"Partner NGO registered: {org.name} ({body.registration_ref.strip()})",
            metadata_json={"organization_id": org.id, "area_hint": org.area_hint, "capacity_kg": org.capacity_kg},
            created_at=now,
        )
    )
    db.commit()
    db.refresh(org)
    db.refresh(user)

    background_tasks.add_task(
        dispatch_owner_email_sync,
        subject=f"[RescueByte] New Partner NGO Onboarding: {org.name}",
        body=f"NGO: {org.name}\nCoordinator: {user.full_name} <{user.email}>\nArea: {org.area_hint}\nDaily Capacity: {org.capacity_kg} kg\nRegistration Ref: {body.registration_ref.strip()}",
        reply_to=user.email,
        settings=settings,
    )

    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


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
