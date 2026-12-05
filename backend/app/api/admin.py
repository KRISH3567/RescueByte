"""Admin endpoints: organization verification, Mandi ceilings, immutable audit trail, and user listing."""

from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, get_app_settings, require_roles, require_roles_csrf
from app.clock import Clock
from app.config import Settings
from app.db.hardening import admin_tx_override
from app.db.models import AuditEvent, AuditLog, MandiPriceCeiling, Organization, User
from app.db.session import get_db
from app.schemas.auth import OrganizationOut, UserOut
from app.schemas.common import AppError
from app.schemas.donation import AuditEventOut
from app.schemas.reports import OrganizationVerifyPatch
from app.services.audit_service import append_security_audit

router = APIRouter(prefix="/admin", tags=["admin"])


def _assert_admin_or_active_demo(auth: AuthContext, settings: Settings) -> None:
    if auth.user.role == "DEMO_OPERATOR" and not settings.demo_mode:
        raise AppError(status_code=403, code="DEMO_DISABLED", message="Demo operator access disabled outside demo mode.")


class MandiCeilingUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(..., min_length=2, max_length=80)
    item_name: str = Field(..., min_length=2, max_length=120)
    max_retail_per_kg_inr: Decimal = Field(..., gt=0, le=Decimal("10000.00"))
    city_zone: str = Field(default="Bengaluru", min_length=2, max_length=120)
    effective_week: str = Field(..., min_length=4, max_length=16)


@router.get("/organizations", response_model=list[OrganizationOut])
def list_organizations(
    auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[Organization]:
    _assert_admin_or_active_demo(auth, settings)
    return list(db.scalars(select(Organization).order_by(Organization.id.asc())).all())


@router.patch("/organizations/{org_id}", response_model=OrganizationOut)
def update_organization_verification(
    org_id: int,
    body: OrganizationVerifyPatch,
    auth: AuthContext = Depends(require_roles_csrf("ADMIN")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> Organization:
    org = db.get(Organization, org_id)
    if org is None:
        raise AppError(status_code=404, code="ORG_NOT_FOUND", message="Organization not found.")
    old_status = org.verified_status
    now = clock.now()
    with admin_tx_override(db):
        org.verified_status = body.verified_status
        org.is_verified = body.verified_status == "VERIFIED"
        if body.fssai_number is not None:
            org.fssai_number = body.fssai_number.strip() or None
            org.fssai_verified = bool(org.fssai_number) and body.verified_status == "VERIFIED"
        # Sync existing users under org to match verified status cleanly
        org_users = db.scalars(select(User).where(User.organization_id == org.id)).all()
        for u in org_users:
            u.is_verified = org.is_verified
    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=auth.user.id,
            actor_role=auth.user.role,
            action="ORG_VERIFICATION_UPDATED",
            old_state=old_status,
            new_state=body.verified_status,
            reason=body.reason.strip(),
            metadata_json={"organization_id": org.id, "organization_name": org.name},
            created_at=now,
        )
    )
    append_security_audit(
        db,
        event_type="ORG_VERIFICATION_UPDATED",
        severity="WARN" if body.verified_status == "SUSPENDED" else "INFO",
        actor_user_id=auth.user.id,
        actor_role=auth.user.login_role,
        target_table="organizations",
        target_id=org.id,
        details={"old_status": old_status, "new_status": body.verified_status, "reason": body.reason.strip()},
        created_at=now,
    )
    db.commit()
    db.refresh(org)
    return org


@router.get("/users", response_model=list[UserOut])
def list_users(
    auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[User]:
    _assert_admin_or_active_demo(auth, settings)
    return list(db.scalars(select(User).order_by(User.id.asc())).all())


@router.get("/audit", response_model=list[AuditEventOut])
def list_audit_events(
    donation_id: int | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[AuditEvent]:
    _assert_admin_or_active_demo(auth, settings)
    stmt = select(AuditEvent).order_by(desc(AuditEvent.id)).limit(limit)
    if donation_id is not None:
        stmt = stmt.where(AuditEvent.donation_id == donation_id)
    return list(db.scalars(stmt).all())


@router.get("/audit-logs")
def list_immutable_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[dict[str, object]]:
    _assert_admin_or_active_demo(auth, settings)
    rows = db.scalars(select(AuditLog).order_by(desc(AuditLog.id)).limit(limit)).all()
    return [
        {
            "id": r.id,
            "event_type": r.event_type,
            "severity": r.severity,
            "actor_user_id": r.actor_user_id,
            "actor_role": r.actor_role,
            "target_table": r.target_table,
            "target_id": r.target_id,
            "donation_id": r.donation_id,
            "details_json": r.details_json,
            "entry_sha256": r.entry_sha256,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/mandi-ceilings")
def list_mandi_ceilings(
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    rows = db.scalars(select(MandiPriceCeiling).order_by(MandiPriceCeiling.category.asc())).all()
    return [
        {
            "id": r.id,
            "category": r.category,
            "item_name": r.item_name,
            "max_retail_per_kg_inr": float(r.max_retail_per_kg_inr),
            "max_40pct_asking_per_kg_inr": round(float(r.max_retail_per_kg_inr) * 0.40, 2),
            "city_zone": r.city_zone,
            "effective_week": r.effective_week,
        }
        for r in rows
    ]


@router.post("/mandi-ceilings", status_code=201)
def upsert_mandi_ceiling(
    body: MandiCeilingUpsert,
    auth: AuthContext = Depends(require_roles_csrf("ADMIN")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    now = clock.now()
    existing = db.scalar(
        select(MandiPriceCeiling).where(
            MandiPriceCeiling.category == body.category.strip(),
            MandiPriceCeiling.item_name == body.item_name.strip(),
            MandiPriceCeiling.city_zone == body.city_zone.strip(),
        )
    )
    if existing is not None:
        existing.max_retail_per_kg_inr = body.max_retail_per_kg_inr
        existing.effective_week = body.effective_week.strip()
        existing.updated_at = now
        row = existing
    else:
        row = MandiPriceCeiling(
            category=body.category.strip(),
            item_name=body.item_name.strip(),
            max_retail_per_kg_inr=body.max_retail_per_kg_inr,
            city_zone=body.city_zone.strip(),
            effective_week=body.effective_week.strip(),
            updated_at=now,
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "category": row.category,
        "item_name": row.item_name,
        "max_retail_per_kg_inr": float(row.max_retail_per_kg_inr),
        "city_zone": row.city_zone,
        "effective_week": row.effective_week,
    }
