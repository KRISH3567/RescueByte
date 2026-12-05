"""Idempotent seed and reset helpers for RescueByte demo & local environments."""

from datetime import timedelta
from decimal import Decimal
import hashlib
import secrets

from argon2 import PasswordHasher
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.clock import Clock, get_clock
from app.config import Settings, get_settings
from app.db.hardening import install_db_hardening_objects
from app.db.models import (
    AIAnalysis,
    AuditEvent,
    Base,
    Claim,
    Delivery,
    Donation,
    Event,
    FssaiSchedule2Log,
    HandoverToken,
    ImpactEvent,
    Inspection,
    Location,
    LocationPing,
    MandiPriceCeiling,
    Notification,
    Organization,
    PassRedemption,
    PriceFlag,
    RescuePass,
    ReviewDecision,
    SponsorshipInquiry,
    UsedNonce,
    User,
    WalletTransaction,
)
from app.db.session import DatabaseManager

_ph = PasswordHasher()
DEMO_PASSWORD = "RescueByteDemo!2026"


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except Exception:
        return False


def ensure_schema(db_manager: DatabaseManager) -> None:
    Base.metadata.create_all(bind=db_manager.engine)
    install_db_hardening_objects(db_manager.engine)


def reset_all_tables(db: Session) -> None:
    """Clear all mutable tables in FK-safe order for demo reset (audit_logs stays append-only)."""
    for model in (
        PassRedemption,
        UsedNonce,
        RescuePass,
        FssaiSchedule2Log,
        WalletTransaction,
        PriceFlag,
        MandiPriceCeiling,
        SponsorshipInquiry,
        LocationPing,
        Notification,
        AuditEvent,
        Event,
        ImpactEvent,
        Delivery,
        HandoverToken,
        Inspection,
        Claim,
        AIAnalysis,
        ReviewDecision,
        Donation,
        Location,
        User,
        Organization,
    ):
        db.execute(delete(model))
    db.commit()


def seed_accounts_only(
    db: Session,
    *,
    clock: Clock | None = None,
    settings: Settings | None = None,
) -> dict[str, int]:
    """Seed clean v2.0 organization & user accounts with ZERO fake donations or predictable prod passwords."""
    clk = clock or get_clock()
    cfg = settings or get_settings()
    now = clk.now()

    existing = db.scalar(select(Organization.id).limit(1))
    if existing is not None:
        return {"organizations": 0, "users": 0, "donations": 0}

    # Never hardcode public DEMO_PASSWORD when demo_mode is False
    bootstrap_secret = (cfg.admin_bootstrap_password or "").strip() or (
        DEMO_PASSWORD if cfg.demo_mode else secrets.token_urlsafe(18)
    )
    pw_hash = hash_password(bootstrap_secret)

    platform_org = Organization(
        name="RescueByte Civic Operations",
        org_type="PLATFORM",
        account_subtype="platform",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=False,
        fssai_number=None,
        accepted_diet_types=[],
        capacity_kg=0.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="Civic Operations Desk, Bengaluru",
        area_hint="Central Bengaluru",
        latitude=12.9716,
        longitude=77.5946,
        is_demo=False,
        created_at=now,
    )
    donor_saffron = Organization(
        name="Saffron Hearth Bakery",
        org_type="DONOR",
        account_subtype="shop_hotel",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="11223344000101",
        accepted_diet_types=["vegetarian", "egg", "vegan"],
        capacity_kg=0.0,
        operating_hours_json={"open": "06:00", "close": "23:00"},
        address="42 Residency Road, Ashok Nagar, Bengaluru",
        area_hint="Ashok Nagar",
        latitude=12.9716,
        longitude=77.5946,
        is_demo=False,
        created_at=now,
    )
    ngo_asha = Organization(
        name="Asha Community Kitchen",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000201",
        accepted_diet_types=["vegetarian", "vegan", "egg", "non-vegetarian"],
        capacity_kg=100.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="14 Cambridge Road, Ulsoor, Bengaluru",
        area_hint="Ulsoor",
        latitude=12.9784,
        longitude=77.6105,
        is_demo=False,
        created_at=now,
    )
    ngo_navjeevan = Organization(
        name="Navjeevan Shelter Trust",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000202",
        accepted_diet_types=["vegetarian", "non-vegetarian", "egg", "vegan"],
        capacity_kg=120.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="9 Richmond Circle, Shantinagar, Bengaluru",
        area_hint="Shantinagar",
        latitude=12.9592,
        longitude=77.5855,
        is_demo=False,
        created_at=now,
    )
    orgs = [platform_org, donor_saffron, ngo_asha, ngo_navjeevan]
    db.add_all(orgs)
    db.flush()

    for org in orgs:
        db.add(
            Location(
                organization_id=org.id,
                label="Primary Kitchen / Hub",
                address=org.address,
                area_hint=org.area_hint,
                latitude=org.latitude,
                longitude=org.longitude,
                created_at=now,
            )
        )

    db.add_all(
        [
            User(
                organization_id=donor_saffron.id,
                email="donor@saffron.local",
                full_name="Aarav Mehta",
                role="DONOR",
                login_role="donor",
                account_subtype="shop_hotel",
                is_verified=True,
                password_hash=pw_hash,
                is_active=True,
                created_at=now,
            ),
            User(
                organization_id=ngo_asha.id,
                email="ngo@asha.local",
                full_name="Priya Sharma",
                role="NGO_COORDINATOR",
                login_role="receiver",
                account_subtype="verified_ngo",
                is_verified=True,
                password_hash=pw_hash,
                is_active=True,
                created_at=now,
            ),
            User(
                organization_id=ngo_asha.id,
                email="buyer@local.test",
                full_name="Kiran Deshmukh",
                role="RECEIVER",
                login_role="receiver",
                account_subtype="individual_buyer",
                is_verified=True,
                password_hash=pw_hash,
                is_active=True,
                created_at=now,
            ),
            User(
                organization_id=ngo_navjeevan.id,
                email="ngo2@navjeevan.local",
                full_name="Rohan Verma",
                role="NGO_COORDINATOR",
                login_role="receiver",
                account_subtype="verified_ngo",
                is_verified=True,
                password_hash=pw_hash,
                is_active=True,
                created_at=now,
            ),
            User(
                organization_id=platform_org.id,
                email="admin@rescuebyte.local",
                full_name="Ananya Iyer",
                role="ADMIN",
                login_role="admin",
                account_subtype="admin",
                is_verified=True,
                password_hash=pw_hash,
                is_active=True,
                created_at=now,
            ),
        ]
    )
    db.commit()
    return {"organizations": len(orgs), "users": 5, "donations": 0}


def seed_demo_data(
    db: Session,
    *,
    clock: Clock | None = None,
    settings: Settings | None = None,
    force_reset: bool = False,
) -> dict[str, int]:
    """Seed fictional demo organizations, users, and completed/active rescues."""
    clk = clock or get_clock()
    cfg = settings or get_settings()
    now = clk.now()

    if force_reset:
        reset_all_tables(db)
    else:
        existing = db.scalar(select(Organization.id).limit(1))
        if existing is not None:
            return {"organizations": 0, "users": 0, "donations": 0}

    pw_hash = hash_password(DEMO_PASSWORD)

    platform_org = Organization(
        name="RescueByte Civic Operations (Demo)",
        org_type="PLATFORM",
        account_subtype="platform",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=False,
        fssai_number=None,
        accepted_diet_types=[],
        capacity_kg=0.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="Civic Operations Desk, Bengaluru",
        area_hint="Central Bengaluru",
        latitude=12.9716,
        longitude=77.5946,
        is_demo=True,
        created_at=now,
    )
    donor_saffron = Organization(
        name="Saffron Hearth Bakery (Demo)",
        org_type="DONOR",
        account_subtype="shop_hotel",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="11223344000101",
        accepted_diet_types=["vegetarian", "egg", "vegan"],
        capacity_kg=0.0,
        operating_hours_json={"open": "06:00", "close": "23:00"},
        address="42 Residency Road, Ashok Nagar, Bengaluru",
        area_hint="Ashok Nagar",
        latitude=12.9716,
        longitude=77.5946,
        is_demo=True,
        created_at=now,
    )
    donor_banyan = Organization(
        name="Banyan Spice Kitchen (Demo)",
        org_type="DONOR",
        account_subtype="shop_hotel",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="11223344000102",
        accepted_diet_types=["vegetarian", "non-vegetarian", "vegan"],
        capacity_kg=0.0,
        operating_hours_json={"open": "07:00", "close": "23:30"},
        address="18 Church Street, Shanthala Nagar, Bengaluru",
        area_hint="Church Street",
        latitude=12.9740,
        longitude=77.5980,
        is_demo=True,
        created_at=now,
    )
    ngo_asha = Organization(
        name="Asha Community Kitchen (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000201",
        accepted_diet_types=["vegetarian", "vegan", "egg"],
        capacity_kg=80.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="14 Cambridge Road, Ulsoor, Bengaluru",
        area_hint="Ulsoor",
        latitude=12.9784,
        longitude=77.6105,
        is_demo=True,
        created_at=now,
    )
    ngo_navjeevan = Organization(
        name="Navjeevan Shelter Trust (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000202",
        accepted_diet_types=["vegetarian", "non-vegetarian", "egg", "vegan"],
        capacity_kg=120.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="9 Richmond Circle, Shantinagar, Bengaluru",
        area_hint="Shantinagar",
        latitude=12.9592,
        longitude=77.5855,
        is_demo=True,
        created_at=now,
    )
    ngo_seva = Organization(
        name="Seva Care Orphanage (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000203",
        accepted_diet_types=["vegetarian", "vegan"],
        capacity_kg=60.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="27 Sampige Road, Malleswaram, Bengaluru",
        area_hint="Malleswaram",
        latitude=12.9905,
        longitude=77.5712,
        is_demo=True,
        created_at=now,
    )
    ngo_uday_far = Organization(
        name="Uday Hope Center (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000204",
        accepted_diet_types=["vegetarian", "non-vegetarian", "egg", "vegan"],
        capacity_kg=90.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="85 Bellary Road, Hebbal, Bengaluru",
        area_hint="Hebbal",
        latitude=13.0358,
        longitude=77.5970,
        is_demo=True,
        created_at=now,
    )
    ngo_kaveri_far = Organization(
        name="Kaveri Elder Home (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="VERIFIED",
        is_verified=True,
        fssai_verified=True,
        fssai_number="21223344000205",
        accepted_diet_types=["vegetarian"],
        capacity_kg=50.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="19 27th Main Road, HSR Layout, Bengaluru",
        area_hint="HSR Layout",
        latitude=12.9121,
        longitude=77.6446,
        is_demo=True,
        created_at=now,
    )
    ngo_pending = Organization(
        name="GreenLeaf Pending Foundation (Demo)",
        org_type="NGO",
        account_subtype="verified_ngo",
        verified_status="PENDING",
        is_verified=False,
        fssai_verified=False,
        fssai_number="21223344000299",
        accepted_diet_types=["vegetarian", "vegan"],
        capacity_kg=40.0,
        operating_hours_json={"open": "00:00", "close": "23:59"},
        address="3 Kasturba Road, Bengaluru",
        area_hint="Kasturba Road",
        latitude=12.9750,
        longitude=77.5900,
        is_demo=True,
        created_at=now,
    )

    orgs = [
        platform_org,
        donor_saffron,
        donor_banyan,
        ngo_asha,
        ngo_navjeevan,
        ngo_seva,
        ngo_uday_far,
        ngo_kaveri_far,
        ngo_pending,
    ]
    db.add_all(orgs)
    db.flush()

    for org in orgs:
        db.add(
            Location(
                organization_id=org.id,
                label="Primary Kitchen / Hub",
                address=org.address,
                area_hint=org.area_hint,
                latitude=org.latitude,
                longitude=org.longitude,
                created_at=now,
            )
        )

    u_donor = User(
        organization_id=donor_saffron.id,
        email="donor@saffron.local",
        full_name="Aarav Mehta (Donor)",
        role="DONOR",
        login_role="donor",
        account_subtype="shop_hotel",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_donor2 = User(
        organization_id=donor_banyan.id,
        email="donor2@banyan.local",
        full_name="Kavita Nair (Donor)",
        role="DONOR",
        login_role="donor",
        account_subtype="shop_hotel",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_ngo = User(
        organization_id=ngo_asha.id,
        email="ngo@asha.local",
        full_name="Priya Sharma (Verified NGO)",
        role="NGO_COORDINATOR",
        login_role="receiver",
        account_subtype="verified_ngo",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_ngo2 = User(
        organization_id=ngo_navjeevan.id,
        email="ngo2@navjeevan.local",
        full_name="Rohan Verma (Verified NGO)",
        role="NGO_COORDINATOR",
        login_role="receiver",
        account_subtype="verified_ngo",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_ngo_pending = User(
        organization_id=ngo_pending.id,
        email="pending.ngo@greenleaf.local",
        full_name="Deepak Rao (Pending NGO)",
        role="NGO_COORDINATOR",
        login_role="receiver",
        account_subtype="verified_ngo",
        is_verified=False,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_buyer = User(
        organization_id=ngo_asha.id,
        email="buyer@local.test",
        full_name="Kiran Deshmukh (Local Buyer)",
        role="RECEIVER",
        login_role="receiver",
        account_subtype="individual_buyer",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_buyer2 = User(
        organization_id=ngo_navjeevan.id,
        email="charity@local.test",
        full_name="Neha Kapoor (Buy & Donate)",
        role="RECEIVER",
        login_role="receiver",
        account_subtype="buy_and_donate",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_admin = User(
        organization_id=platform_org.id,
        email="admin@rescuebyte.local",
        full_name="Ananya Iyer (Admin)",
        role="ADMIN",
        login_role="admin",
        account_subtype="admin",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    u_demo = User(
        organization_id=platform_org.id,
        email="demo@rescuebyte.local",
        full_name="Demo Operator",
        role="DEMO_OPERATOR",
        login_role="admin",
        account_subtype="admin",
        is_verified=True,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
    )
    db.add_all([u_donor, u_donor2, u_ngo, u_ngo2, u_ngo_pending, u_buyer, u_buyer2, u_admin, u_demo])
    db.flush()

    # Completed rescue #1
    d1_start = now - timedelta(hours=5)
    d1 = Donation(
        donor_org_id=donor_saffron.id,
        created_by_user_id=u_donor.id,
        status="COMPLETED",
        version=5,
        food_name="Whole-Wheat Focaccia & Herb Rolls",
        category="Bakery",
        diet_type="vegan",
        storage_form="PREPARED",
        prepared_at=d1_start - timedelta(hours=1),
        use_by_at=d1_start + timedelta(hours=8),
        storage_method="ambient",
        temperature_c=22.0,
        temperature_unknown=False,
        weight_kg=14.0,
        allergens="Wheat gluten",
        packaging_condition="Sealed food-grade kraft trays",
        pickup_address=donor_saffron.address,
        pickup_area_hint=donor_saffron.area_hint,
        pickup_lat=donor_saffron.latitude,
        pickup_lng=donor_saffron.longitude,
        pickup_window_start=d1_start,
        pickup_deadline=d1_start + timedelta(hours=4),
        photo_path=None,
        no_photo_reason="Seeded historical rescue record",
        facts_locked_at=d1_start + timedelta(minutes=20),
        submitted_at=d1_start,
        claimed_at=d1_start + timedelta(minutes=20),
        claim_deadline=d1_start + timedelta(minutes=55),
        inspected_at=d1_start + timedelta(minutes=42),
        inspection_valid_until=d1_start + timedelta(minutes=62),
        picked_up_at=d1_start + timedelta(minutes=45),
        delivered_at=d1_start + timedelta(minutes=78),
        created_at=d1_start - timedelta(minutes=5),
        updated_at=d1_start + timedelta(minutes=78),
    )
    db.add(d1)
    db.flush()
    c1 = Claim(
        donation_id=d1.id,
        ngo_org_id=ngo_asha.id,
        claimed_by_user_id=u_ngo.id,
        receiver_user_id=u_ngo.id,
        assigned_volunteer_id=None,
        claim_intent="ngo",
        claimed_qty_kg=14.0,
        slot_count=1,
        eta_minutes=25,
        status="COMPLETED",
        claimed_at=d1.claimed_at,
        claim_deadline=d1.claim_deadline,
        arrived_at=d1_start + timedelta(minutes=38),
        ended_at=d1.delivered_at,
        end_reason="Delivered and confirmed by NGO staff",
    )
    db.add(c1)
    db.flush()
    db.add(
        Inspection(
            donation_id=d1.id,
            claim_id=c1.id,
            volunteer_user_id=u_ngo.id,
            inspector_user_id=u_ngo.id,
            visual_ok=True,
            odour_ok=True,
            packaging_handling_ok=True,
            label_complete_ok=True,
            temperature_c=22.0,
            temperature_ok=True,
            measured_weight_kg=14.0,
            fit_decision="FIT_TO_EAT",
            notes="Freshly baked loaves, trays intact and labeled.",
            valid_until=d1.inspection_valid_until,
            created_at=d1.inspected_at,
        )
    )
    db.add(
        HandoverToken(
            donation_id=d1.id,
            claim_id=c1.id,
            volunteer_user_id=u_ngo.id,
            receiver_user_id=u_ngo.id,
            otp_salt="demo1",
            code_hash=hashlib.sha256(b"demo-seed-1").hexdigest(),
            expires_at=d1.picked_up_at + timedelta(minutes=5),
            attempts=0,
            used_at=d1.picked_up_at,
            created_at=d1.inspected_at,
        )
    )
    db.add(
        Delivery(
            donation_id=d1.id,
            claim_id=c1.id,
            confirmed_by_user_id=u_ngo.id,
            outcome="COMPLETED",
            received_weight_kg=14.0,
            condition_notes="Received intact at Asha kitchen",
            distributed_qty_kg=14.0,
            distribution_area="Ulsoor Community Meal Counter",
            distributed_at=d1.delivered_at + timedelta(minutes=40),
            created_at=d1.delivered_at,
        )
    )
    db.add(
        ImpactEvent(
            donation_id=d1.id,
            ngo_org_id=ngo_asha.id,
            rescued_weight_kg=14.0,
            estimated_servings=round(14.0 / cfg.kg_per_serving, 1),
            created_at=d1.delivered_at,
        )
    )
    db.add(
        ReviewDecision(
            donation_id=d1.id,
            policy_version=cfg.policy_version,
            decision="ADMIN_APPROVE",
            rule_ids_json=["R-NO-PHOTO"],
            reason="Verified bakery source during morning shift.",
            reviewer_user_id=u_admin.id,
            created_at=d1_start + timedelta(minutes=5),
        )
    )

    # Completed rescue #2
    d2_start = now - timedelta(hours=3, minutes=30)
    d2 = Donation(
        donor_org_id=donor_banyan.id,
        created_by_user_id=u_donor2.id,
        status="COMPLETED",
        version=5,
        food_name="Chilled Vegetable Pulao & Raita",
        category="Prepared Meals",
        diet_type="vegetarian",
        storage_form="PREPARED",
        prepared_at=d2_start - timedelta(minutes=45),
        use_by_at=d2_start + timedelta(hours=7),
        storage_method="cold",
        temperature_c=4.2,
        temperature_unknown=False,
        weight_kg=22.4,
        allergens="Dairy (curd)",
        packaging_condition="Chilled GN stainless pans with cling seal",
        pickup_address=donor_banyan.address,
        pickup_area_hint=donor_banyan.area_hint,
        pickup_lat=donor_banyan.latitude,
        pickup_lng=donor_banyan.longitude,
        pickup_window_start=d2_start,
        pickup_deadline=d2_start + timedelta(hours=3),
        photo_path=None,
        no_photo_reason="Seeded historical rescue record",
        facts_locked_at=d2_start + timedelta(minutes=15),
        submitted_at=d2_start,
        claimed_at=d2_start + timedelta(minutes=15),
        claim_deadline=d2_start + timedelta(minutes=50),
        inspected_at=d2_start + timedelta(minutes=34),
        inspection_valid_until=d2_start + timedelta(minutes=54),
        picked_up_at=d2_start + timedelta(minutes=38),
        delivered_at=d2_start + timedelta(minutes=66),
        created_at=d2_start - timedelta(minutes=5),
        updated_at=d2_start + timedelta(minutes=66),
    )
    db.add(d2)
    db.flush()
    c2 = Claim(
        donation_id=d2.id,
        ngo_org_id=ngo_navjeevan.id,
        claimed_by_user_id=u_ngo2.id,
        receiver_user_id=u_ngo2.id,
        assigned_volunteer_id=None,
        claim_intent="ngo",
        claimed_qty_kg=22.4,
        slot_count=1,
        eta_minutes=25,
        status="COMPLETED",
        claimed_at=d2.claimed_at,
        claim_deadline=d2.claim_deadline,
        arrived_at=d2_start + timedelta(minutes=30),
        ended_at=d2.delivered_at,
        end_reason="Delivered and confirmed by NGO staff",
    )
    db.add(c2)
    db.flush()
    db.add(
        Inspection(
            donation_id=d2.id,
            claim_id=c2.id,
            volunteer_user_id=u_ngo2.id,
            inspector_user_id=u_ngo2.id,
            visual_ok=True,
            odour_ok=True,
            packaging_handling_ok=True,
            label_complete_ok=True,
            temperature_c=4.5,
            temperature_ok=True,
            measured_weight_kg=22.4,
            fit_decision="FIT_TO_EAT",
            notes="Verified chilled core temperature at 4.5C.",
            valid_until=d2.inspection_valid_until,
            created_at=d2.inspected_at,
        )
    )
    db.add(
        HandoverToken(
            donation_id=d2.id,
            claim_id=c2.id,
            volunteer_user_id=u_ngo2.id,
            receiver_user_id=u_ngo2.id,
            otp_salt="demo2",
            code_hash=hashlib.sha256(b"demo-seed-2").hexdigest(),
            expires_at=d2.picked_up_at + timedelta(minutes=5),
            attempts=0,
            used_at=d2.picked_up_at,
            created_at=d2.inspected_at,
        )
    )
    db.add(
        Delivery(
            donation_id=d2.id,
            claim_id=c2.id,
            confirmed_by_user_id=u_ngo2.id,
            outcome="COMPLETED",
            received_weight_kg=22.0,
            condition_notes="Chilled insulated box intact; 22.0 kg net",
            distributed_qty_kg=22.0,
            distribution_area="Shantinagar Shelter Dinner",
            distributed_at=d2.delivered_at + timedelta(minutes=30),
            created_at=d2.delivered_at,
        )
    )
    db.add(
        ImpactEvent(
            donation_id=d2.id,
            ngo_org_id=ngo_navjeevan.id,
            rescued_weight_kg=22.0,
            estimated_servings=round(22.0 / cfg.kg_per_serving, 1),
            created_at=d2.delivered_at,
        )
    )

    # Available listing ready for claim in live demo
    d3 = Donation(
        donor_org_id=donor_saffron.id,
        created_by_user_id=u_donor.id,
        status="AVAILABLE",
        version=2,
        food_name="Packaged Millet Crackers & Fruit Cups",
        category="Packaged Snacks",
        diet_type="vegetarian",
        storage_form="PACKAGED",
        prepared_at=now - timedelta(hours=2),
        use_by_at=now + timedelta(hours=8),
        storage_method="cold",
        temperature_c=5.0,
        temperature_unknown=False,
        weight_kg=12.5,
        remaining_kg=12.5,
        routing_mode="bulk_ngo",
        retail_price=Decimal("100.00"),
        asking_price=Decimal("0.00"),
        visibility="all_buyers",
        allergens="Millet, trace tree nuts",
        ingredients="Ragi flour, rock salt, seasonal cut papaya & melon",
        manufacturer="Saffron Hearth Bakery",
        batch_number="SHB-2026-1203A",
        original_expiry_at=now + timedelta(hours=10),
        packaging_condition="Factory-sealed tamper-evident tubs",
        pickup_address=donor_saffron.address,
        pickup_area_hint=donor_saffron.area_hint,
        pickup_lat=donor_saffron.latitude,
        pickup_lng=donor_saffron.longitude,
        pickup_window_start=now - timedelta(minutes=15),
        pickup_deadline=now + timedelta(hours=3, minutes=30),
        photo_path=None,
        no_photo_reason="Demo pre-verified packaged batch",
        submitted_at=now - timedelta(minutes=20),
        created_at=now - timedelta(minutes=25),
        updated_at=now - timedelta(minutes=20),
    )
    db.add(d3)
    db.flush()
    db.add(
        AIAnalysis(
            donation_id=d3.id,
            status="FALLBACK",
            provider="fallback",
            model="none",
            version=cfg.ai_version,
            food_labels_json=[],
            short_description="No visual analysis performed",
            visible_concern_flags_json=[],
            requires_human_review=True,
            confidence=None,
            processing_ms=0,
            limitations="Advisory only; physical inspection required before pickup.",
            created_at=now - timedelta(minutes=20),
        )
    )
    db.add(
        ReviewDecision(
            donation_id=d3.id,
            policy_version=cfg.policy_version,
            decision="ADMIN_APPROVE",
            rule_ids_json=["R-NO-PHOTO"],
            reason="Demo pre-approved packaged lot ready for NGO claim.",
            reviewer_user_id=u_admin.id,
            created_at=now - timedelta(minutes=18),
        )
    )

    # Held listing waiting in Admin Review Queue
    d4 = Donation(
        donor_org_id=donor_banyan.id,
        created_by_user_id=u_donor2.id,
        status="PENDING_REVIEW",
        version=1,
        food_name="Steamed Idli & Sambar Containers",
        category="Prepared Meals",
        diet_type="vegetarian",
        storage_form="PREPARED",
        prepared_at=now - timedelta(minutes=45),
        use_by_at=now + timedelta(hours=5),
        storage_method="cold",
        temperature_c=None,
        temperature_unknown=True,
        weight_kg=16.0,
        allergens="Mustard seeds, lentils",
        packaging_condition="Insulated polycarbonate cambros",
        pickup_address=donor_banyan.address,
        pickup_area_hint=donor_banyan.area_hint,
        pickup_lat=donor_banyan.latitude,
        pickup_lng=donor_banyan.longitude,
        pickup_window_start=now,
        pickup_deadline=now + timedelta(hours=3),
        photo_path=None,
        no_photo_reason="Thermometer battery being replaced at kitchen pass",
        submitted_at=now - timedelta(minutes=10),
        created_at=now - timedelta(minutes=12),
        updated_at=now - timedelta(minutes=10),
    )
    db.add(d4)
    db.flush()
    db.add(
        ReviewDecision(
            donation_id=d4.id,
            policy_version=cfg.policy_version,
            decision="HOLD_REVIEW",
            rule_ids_json=["R-TEMP-UNKNOWN", "R-NO-PHOTO"],
            reason="Temperature declared unknown and no photo attached; requires admin review.",
            reviewer_user_id=None,
            created_at=now - timedelta(minutes=10),
        )
    )

    # Walk-in micro-surplus (<10 kg) available for 1 kg Buyer / RescuePass slots (<=40% capped)
    d5 = Donation(
        donor_org_id=donor_saffron.id,
        created_by_user_id=u_donor.id,
        status="AVAILABLE",
        version=1,
        food_name="Fresh Apples & Bakery Multi-Grain Loaves",
        category="Produce & Bakery",
        diet_type="vegan",
        storage_form="PACKAGED",
        prepared_at=now - timedelta(hours=1),
        use_by_at=now + timedelta(hours=10),
        storage_method="ambient",
        temperature_c=20.0,
        temperature_unknown=False,
        weight_kg=6.0,
        remaining_kg=6.0,
        slot_size_kg=1.0,
        retail_price=Decimal("100.00"),
        asking_price=Decimal("30.00"),
        ocr_mrp=Decimal("100.00"),
        visibility="all_buyers",
        routing_mode="walkin_micro",
        auto_free_optin=True,
        allergens="Wheat gluten",
        ingredients="Fresh apples, seeded sourdough loaves",
        manufacturer="Saffron Hearth Bakery",
        batch_number="SHB-MICRO-01",
        packaging_condition="Counter-ready recyclable paper bags (1 kg lots)",
        pickup_address=donor_saffron.address,
        pickup_area_hint=donor_saffron.area_hint,
        pickup_lat=donor_saffron.latitude,
        pickup_lng=donor_saffron.longitude,
        pickup_window_start=now - timedelta(minutes=10),
        pickup_deadline=now + timedelta(hours=4),
        photo_path=None,
        no_photo_reason="Demo pre-verified walk-in micro lot",
        submitted_at=now - timedelta(minutes=10),
        created_at=now - timedelta(minutes=15),
        updated_at=now - timedelta(minutes=10),
    )
    db.add(d5)
    db.flush()

    db.add_all(
        [
            MandiPriceCeiling(
                category="Bakery",
                item_name="Artisan Bread & Loaves",
                max_retail_per_kg_inr=Decimal("160.00"),
                city_zone="Bengaluru",
                effective_week="2026-W49",
                updated_at=now,
            ),
            MandiPriceCeiling(
                category="Produce & Bakery",
                item_name="Fresh Apples",
                max_retail_per_kg_inr=Decimal("140.00"),
                city_zone="Bengaluru",
                effective_week="2026-W49",
                updated_at=now,
            ),
            MandiPriceCeiling(
                category="Prepared Meals",
                item_name="Cooked Rice & Dal",
                max_retail_per_kg_inr=Decimal("120.00"),
                city_zone="Bengaluru",
                effective_week="2026-W49",
                updated_at=now,
            ),
        ]
    )

    pin_salt = "demorescuepasssalt"
    pin_hash = hashlib.sha256(f"{pin_salt}:2468".encode("utf-8")).hexdigest()
    db.add(
        RescuePass(
            issuer_ngo_org_id=ngo_asha.id,
            issued_by_user_id=u_ngo.id,
            beneficiary_alias="Asha Card #101 (Ulsoor Family)",
            phone_hash=hashlib.sha256(b"+919900010101").hexdigest(),
            pin_salt=pin_salt,
            pin_hash=pin_hash,
            qr_pass_uuid="rb-pass-ulsoor-101",
            daily_limit=2,
            home_lat=ngo_asha.latitude,
            home_lng=ngo_asha.longitude,
            funded_balance_inr=Decimal("120.00"),
            active_status="ACTIVE",
            created_at=now,
            updated_at=now,
        )
    )

    db.add(
        AuditEvent(
            donation_id=None,
            actor_user_id=u_demo.id,
            actor_role="DEMO_OPERATOR",
            action="DEMO_SEED",
            old_state=None,
            new_state=None,
            reason="Initial v2.0 demo seed loaded",
            metadata_json={"organizations": len(orgs), "donations": 5},
            created_at=now,
        )
    )
    db.commit()
    return {"organizations": len(orgs), "users": 9, "donations": 5}
