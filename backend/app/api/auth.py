"""Authentication routes: strict 2-login (donor/receiver) + admin, CSRF, session revocation, PENDING verification."""

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
import re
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
    ReceiverRegisterRequest,
    UserOut,
)
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit
from app.services.auth_service import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE_SECONDS,
    RateLimiter,
    authenticate_user,
    create_session_token,
    decode_session_token,
    get_client_ip,
    is_session_revoked,
    revoke_session_token,
)
from app.services.email_service import dispatch_owner_email_sync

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
        payment_mode=settings.payment_mode,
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
    client_ip = get_client_ip(request, settings)
    limiter.check(f"login:{client_ip}", limit=20, window_seconds=60)
    user = authenticate_user(db, body.email, body.password)
    if user.role == "VOLUNTEER":
        raise AppError(status_code=403, code="ROLE_RETIRED", message="Volunteer logins are retired under v2.0.")
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise AppError(status_code=500, code="ORG_MISSING", message="Organization missing.")
    if org.verified_status == "SUSPENDED":
        raise AppError(status_code=403, code="ORG_SUSPENDED", message="This organization account is suspended.")
    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    append_security_audit(
        db,
        event_type="AUTH_LOGIN_SUCCESS",
        severity="INFO",
        actor_user_id=user.id,
        actor_role=user.login_role,
        target_table="users",
        target_id=user.id,
        details={"email": user.email, "client_ip": client_ip},
        created_at=clock.now(),
    )
    db.commit()
    return _build_auth_me(user, org, csrf_token, settings, clock)


@router.post("/demo-switch", response_model=AuthMeOut)
def demo_switch(
    body: DemoSwitchRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    if not settings.demo_mode or settings.app_env == "production":
        raise AppError(status_code=403, code="DEMO_DISABLED", message="Role switcher is allowed only in non-production demo mode.")
    client_ip = get_client_ip(request, settings)
    limiter.check(f"demo_switch:{client_ip}", limit=30, window_seconds=60)

    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user is None or not user.is_active or user.role == "VOLUNTEER":
        raise AppError(status_code=404, code="USER_NOT_FOUND", message="Demo account not found.")
    org = db.get(Organization, user.organization_id)
    if org is None or not org.is_demo:
        raise AppError(status_code=403, code="DEMO_ONLY_ORG", message="Demo switcher can only access seeded demo organizations.")
    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


@router.post("/logout")
def logout(
    response: Response,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, bool]:
    revoke_session_token(db, sid=auth.sid, now=clock.now())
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
    client_ip = get_client_ip(request, settings)
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    cleaned_fssai = re.sub(r"[\s-]+", "", body.proof_reference.strip())
    if settings.app_env == "production" and body.account_subtype == "shop_hotel" and not re.fullmatch(r"\d{14}", cleaned_fssai):
        raise AppError(
            status_code=422,
            code="INVALID_FSSAI_FORMAT",
            message="Production commercial accounts require a valid 14-digit FSSAI license number.",
            field_errors={"proof_reference": ["Enter a 14-digit numeric FSSAI license number."]},
        )

    now = clock.now()
    # Commercial/shop donor self-registrations ALWAYS start PENDING admin verification (anti-self-verify).
    org = Organization(
        name=body.shop_name.strip(),
        org_type="DONOR",
        account_subtype=body.account_subtype,
        verified_status="PENDING",
        is_verified=False,
        fssai_verified=False,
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
        login_role="donor",
        account_subtype=body.account_subtype,
        is_verified=False,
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
            action="DONOR_SELF_REGISTERED_PENDING",
            old_state=None,
            new_state="PENDING",
            reason=f"Pending donor verification: {org.name} ({body.proof_reference.strip()})",
            metadata_json={"organization_id": org.id, "area_hint": org.area_hint, "subtype": body.account_subtype},
            created_at=now,
        )
    )
    append_security_audit(
        db,
        event_type="DONOR_REGISTERED_PENDING",
        severity="INFO",
        actor_user_id=user.id,
        actor_role="donor",
        target_table="organizations",
        target_id=org.id,
        details={"subtype": body.account_subtype, "area_hint": org.area_hint},
        created_at=now,
    )
    db.commit()
    db.refresh(org)
    db.refresh(user)

    background_tasks.add_task(
        dispatch_owner_email_sync,
        subject=f"[RescueByte] Pending Donor Onboarding: {org.name}",
        body=f"Shop/Donor: {org.name}\nSubtype: {body.account_subtype}\nContact: {user.full_name} <{user.email}>\nArea: {org.area_hint}\nProof Ref: {body.proof_reference.strip()}\nStatus: PENDING ADMIN VERIFICATION",
        reply_to=user.email,
        settings=settings,
    )

    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


def _create_receiver_account(
    *,
    db: Session,
    background_tasks: BackgroundTasks,
    settings: Settings,
    clock: Clock,
    name: str,
    full_name: str,
    clean_email: str,
    password: str,
    account_subtype: str,
    area_hint: str,
    address: str,
    registration_ref: str,
    capacity_kg: float,
    latitude: float,
    longitude: float,
) -> tuple[User, Organization]:
    now = clock.now()
    # Individual buyers can browse/reserve walk-in <=3 kg micro-slots immediately (no NGO bulk rights);
    # NGOs and Buy-and-Donate charities require explicit ADMIN verification before bulk claims.
    is_ind = account_subtype == "individual_buyer"
    org = Organization(
        name=name.strip(),
        org_type="RECEIVER" if is_ind else "NGO",
        account_subtype=account_subtype,
        verified_status="VERIFIED" if is_ind else "PENDING",
        is_verified=is_ind,
        fssai_verified=False,
        fssai_number=registration_ref.strip()[:32],
        accepted_diet_types=["vegetarian", "vegan", "egg", "non-vegetarian"],
        capacity_kg=3.0 if is_ind else capacity_kg,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address=address.strip(),
        area_hint=area_hint.strip(),
        latitude=latitude,
        longitude=longitude,
        is_demo=False,
        created_at=now,
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=clean_email,
        full_name=full_name.strip(),
        role="RECEIVER" if is_ind else "NGO_COORDINATOR",
        login_role="receiver",
        account_subtype=account_subtype,
        is_verified=is_ind,
        password_hash=hash_password(password),
        is_active=True,
        created_at=now,
    )
    db.add(user)
    db.flush()

    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=user.id,
            actor_role=user.role,
            action="RECEIVER_REGISTERED",
            old_state=None,
            new_state=org.verified_status,
            reason=f"Receiver onboarded ({account_subtype}): {org.name}",
            metadata_json={"organization_id": org.id, "area_hint": org.area_hint, "subtype": account_subtype},
            created_at=now,
        )
    )
    append_security_audit(
        db,
        event_type="RECEIVER_REGISTERED",
        severity="INFO",
        actor_user_id=user.id,
        actor_role="receiver",
        target_table="organizations",
        target_id=org.id,
        details={"subtype": account_subtype, "verified_status": org.verified_status},
        created_at=now,
    )
    db.commit()
    db.refresh(org)
    db.refresh(user)

    background_tasks.add_task(
        dispatch_owner_email_sync,
        subject=f"[RescueByte] Receiver Onboarding ({account_subtype}): {org.name}",
        body=f"Organization: {org.name}\nSubtype: {account_subtype}\nStatus: {org.verified_status}\nContact: {user.full_name} <{user.email}>\nArea: {org.area_hint}",
        reply_to=user.email,
        settings=settings,
    )
    return user, org


@router.post("/register-receiver", response_model=AuthMeOut)
def register_receiver(
    body: ReceiverRegisterRequest,
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> AuthMeOut:
    client_ip = get_client_ip(request, settings)
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    user, org = _create_receiver_account(
        db=db,
        background_tasks=background_tasks,
        settings=settings,
        clock=clock,
        name=body.organization_name,
        full_name=body.full_name,
        clean_email=clean_email,
        password=body.password,
        account_subtype=body.account_subtype,
        area_hint=body.area_hint,
        address=body.address,
        registration_ref=body.registration_ref,
        capacity_kg=body.capacity_kg,
        latitude=body.latitude,
        longitude=body.longitude,
    )
    cookie_val, csrf_token = create_session_token(user.id, settings)
    _set_session_cookie(response, cookie_val, settings)
    return _build_auth_me(user, org, csrf_token, settings, clock)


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
    client_ip = get_client_ip(request, settings)
    limiter.check(f"register:{client_ip}", limit=20, window_seconds=60)
    clean_email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)) is not None:
        raise AppError(status_code=409, code="EMAIL_EXISTS", message="An account with that email already exists.")

    user, org = _create_receiver_account(
        db=db,
        background_tasks=background_tasks,
        settings=settings,
        clock=clock,
        name=body.ngo_name,
        full_name=body.full_name,
        clean_email=clean_email,
        password=body.password,
        account_subtype="verified_ngo",
        area_hint=body.area_hint,
        address=body.address,
        registration_ref=body.registration_ref,
        capacity_kg=body.capacity_kg,
        latitude=body.latitude,
        longitude=body.longitude,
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
        return {"authenticated": False, "demo_mode": settings.demo_mode, "payment_mode": settings.payment_mode, "session": None}
    payload = decode_session_token(cookie_val, settings)
    if not payload or is_session_revoked(db, str(payload.get("sid", ""))):
        return {"authenticated": False, "demo_mode": settings.demo_mode, "payment_mode": settings.payment_mode, "session": None}
    user = db.get(User, int(payload["uid"]))
    if user is None or not user.is_active or user.role == "VOLUNTEER":
        return {"authenticated": False, "demo_mode": settings.demo_mode, "payment_mode": settings.payment_mode, "session": None}
    org = db.get(Organization, user.organization_id)
    if org is None or org.verified_status == "SUSPENDED":
        return {"authenticated": False, "demo_mode": settings.demo_mode, "payment_mode": settings.payment_mode, "session": None}
    me_out = _build_auth_me(user, org, str(payload["csrf"]), settings, clock)
    return {"authenticated": True, "demo_mode": settings.demo_mode, "payment_mode": settings.payment_mode, "session": me_out.model_dump()}
