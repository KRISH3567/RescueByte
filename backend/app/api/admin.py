"""Admin endpoints: organization verification, volunteer/user listing, and audit trail."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, require_roles, require_roles_csrf
from app.clock import Clock
from app.db.models import AuditEvent, Organization, User
from app.db.session import get_db
from app.schemas.auth import OrganizationOut, UserOut
from app.schemas.common import AppError
from app.schemas.donation import AuditEventOut
from app.schemas.reports import OrganizationVerifyPatch

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/organizations", response_model=list[OrganizationOut])
def list_organizations(
    _auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
) -> list[Organization]:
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
    org.verified_status = body.verified_status
    if body.fssai_number is not None:
        org.fssai_number = body.fssai_number.strip() or None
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
            created_at=clock.now(),
        )
    )
    db.commit()
    db.refresh(org)
    return org


@router.get("/users", response_model=list[UserOut])
def list_users(
    auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR", "NGO_COORDINATOR")),
    db: Session = Depends(get_db),
) -> list[User]:
    stmt = select(User).order_by(User.id.asc())
    if auth.user.role == "NGO_COORDINATOR":
        stmt = stmt.where(User.organization_id == auth.organization.id, User.role == "VOLUNTEER")
    return list(db.scalars(stmt).all())


@router.get("/audit", response_model=list[AuditEventOut])
def list_audit_events(
    donation_id: int | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _auth: AuthContext = Depends(require_roles("ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
) -> list[AuditEvent]:
    stmt = select(AuditEvent).order_by(desc(AuditEvent.id)).limit(limit)
    if donation_id is not None:
        stmt = stmt.where(AuditEvent.donation_id == donation_id)
    return list(db.scalars(stmt).all())
