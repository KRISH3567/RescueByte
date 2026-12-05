"""SQLAlchemy 2.x ORM models for RescueByte v2.0 (FastAPI + PostgreSQL/PostGIS & SQLite WAL)."""

from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    event,
    false,
    text,
    true,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class UTCDateTime(TypeDecorator):
    """Store datetimes as UTC and guarantee timezone-aware UTC datetimes on read."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Any) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)

    def process_result_value(self, value: datetime | None, dialect: Any) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


class Base(DeclarativeBase):
    pass


class AdminTxGuard(Base):
    """Single-row transactional guard used by SQLite triggers to mirror PG SET LOCAL."""

    __tablename__ = "_admin_tx_guard"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    active: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class Organization(Base):
    __tablename__ = "organizations"
    __table_args__ = (
        CheckConstraint(
            "account_subtype IN ('shop_hotel', 'home_donor', 'verified_ngo', 'buy_and_donate', 'individual_buyer', 'platform')",
            name="ck_organizations_subtype",
        ),
        CheckConstraint("capacity_kg >= 0", name="ck_organizations_capacity_nonneg"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    org_type: Mapped[str] = mapped_column(String(32), nullable=False)  # DONOR | NGO | RECEIVER | PLATFORM
    account_subtype: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="shop_hotel",
        server_default="shop_hotel",
    )
    verified_status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING")
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    fssai_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    fssai_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    accepted_diet_types: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    wishlist_categories: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list, server_default="[]")
    capacity_kg: Mapped[float] = mapped_column(Float, nullable=False, default=50.0)
    operating_hours_json: Mapped[dict[str, str]] = mapped_column(JSON, nullable=False, default=dict)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    area_hint: Mapped[str] = mapped_column(String(120), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    payout_upi_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    payout_bank_ifsc: Mapped[str | None] = mapped_column(String(20), nullable=True)
    payouts_paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    cooldown_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)

    users: Mapped[list["User"]] = relationship(back_populates="organization")
    locations: Mapped[list["Location"]] = relationship(back_populates="organization")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("login_role IN ('donor', 'receiver', 'admin')", name="ck_users_login_role"),
        CheckConstraint(
            "account_subtype IN ('shop_hotel', 'home_donor', 'verified_ngo', 'buy_and_donate', 'individual_buyer', 'admin')",
            name="ck_users_account_subtype",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    login_role: Mapped[str] = mapped_column(String(32), nullable=False, default="donor", server_default="donor")
    account_subtype: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="shop_hotel",
        server_default="shop_hotel",
    )
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)

    organization: Mapped["Organization"] = relationship(back_populates="users")


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    area_hint: Mapped[str] = mapped_column(String(120), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)

    organization: Mapped["Organization"] = relationship(back_populates="locations")


class Donation(Base):
    __tablename__ = "donations"
    __table_args__ = (
        CheckConstraint("weight_kg > 0", name="ck_donations_weight_pos"),
        CheckConstraint("remaining_kg >= 0 AND remaining_kg <= weight_kg", name="ck_donations_remaining_kg"),
        CheckConstraint("retail_price >= 0", name="ck_donations_retail_nonneg"),
        CheckConstraint("asking_price >= 0", name="ck_donations_asking_nonneg"),
        CheckConstraint("asking_price <= ROUND(retail_price * 0.40, 2)", name="ck_donations_price_cap"),
        CheckConstraint(
            "ocr_mrp IS NULL OR (ocr_mrp > 0 AND asking_price <= ROUND(ocr_mrp * 0.40, 2))",
            name="ck_donations_ocr_mrp_cap",
        ),
        CheckConstraint("visibility IN ('ngo_only', 'all_buyers')", name="ck_donations_visibility"),
        CheckConstraint("routing_mode IN ('walkin_micro', 'bulk_ngo')", name="ck_donations_routing_mode"),
        CheckConstraint("decay_stage IN (0, 1, 2)", name="ck_donations_decay_stage"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donor_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    created_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="DRAFT", index=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    food_name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    diet_type: Mapped[str] = mapped_column(String(32), nullable=False)
    storage_form: Mapped[str] = mapped_column(String(24), nullable=False)  # PACKAGED | PREPARED
    prepared_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    use_by_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    storage_method: Mapped[str] = mapped_column(String(32), nullable=False)  # cold | hot | ambient
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    temperature_unknown: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    remaining_kg: Mapped[float] = mapped_column(Float, nullable=False, server_default="0")
    slot_size_kg: Mapped[float] = mapped_column(Float, nullable=False, default=1.0, server_default="1.0")
    allergens: Mapped[str] = mapped_column(String(240), nullable=False)

    # Hard 0%-40% Dynamic Pricing & Visibility
    retail_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    asking_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    ocr_mrp: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR", server_default="INR")
    visibility: Mapped[str] = mapped_column(String(24), nullable=False, default="all_buyers", server_default="all_buyers")
    routing_mode: Mapped[str] = mapped_column(String(24), nullable=False, default="bulk_ngo", server_default="bulk_ngo")
    auto_free_optin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    decay_stage: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    priority_ngo_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    disposal_route: Mapped[str | None] = mapped_column(String(32), nullable=True)
    price_flag_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    is_price_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())

    ingredients: Mapped[str | None] = mapped_column(Text, nullable=True)
    manufacturer: Mapped[str | None] = mapped_column(String(160), nullable=True)
    batch_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    original_expiry_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    packaging_condition: Mapped[str] = mapped_column(String(120), nullable=False)
    pickup_address: Mapped[str] = mapped_column(String(300), nullable=False)
    pickup_area_hint: Mapped[str] = mapped_column(String(120), nullable=False)
    pickup_lat: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_lng: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_window_start: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    pickup_deadline: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)

    photo_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    no_photo_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    facts_locked_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    submitted_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    claimed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    claim_deadline: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    inspected_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    inspection_valid_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    picked_up_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


@event.listens_for(Donation, "before_insert")
def _donation_before_insert(_mapper: Any, _connection: Any, target: Donation) -> None:
    if target.remaining_kg is None:
        target.remaining_kg = float(target.weight_kg)
    if not target.routing_mode:
        target.routing_mode = "walkin_micro" if float(target.weight_kg) < 10.0 else "bulk_ngo"


class ReviewDecision(Base):
    __tablename__ = "review_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)
    rule_ids_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    reviewer_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class AIAnalysis(Base):
    __tablename__ = "ai_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)  # READY_GEMINI | FALLBACK | ERROR
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    food_labels_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    short_description: Mapped[str] = mapped_column(Text, nullable=False)
    visible_concern_flags_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    requires_human_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    processing_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    limitations: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class Claim(Base):
    __tablename__ = "claims"
    __table_args__ = (
        Index(
            "uq_claims_active_donation",
            "donation_id",
            unique=True,
            sqlite_where=text("status = 'ACTIVE' AND claim_intent = 'ngo'"),
            postgresql_where=text("status = 'ACTIVE' AND claim_intent = 'ngo'"),
        ),
        CheckConstraint(
            "claim_intent IN ('ngo', 'buy_donate', 'personal', 'rescue_pass')",
            name="ck_claims_intent",
        ),
        CheckConstraint("claimed_qty_kg >= 0", name="ck_claims_qty_nonneg"),
        CheckConstraint("slot_count >= 1", name="ck_claims_slot_count"),
        CheckConstraint(
            "payment_status IN ('NONE', 'PENDING', 'ESCROW_HELD', 'SETTLED', 'REFUNDED', 'FAILED')",
            name="ck_claims_payment_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    ngo_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    claimed_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    receiver_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    assigned_volunteer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    claim_intent: Mapped[str] = mapped_column(String(24), nullable=False, default="ngo", server_default="ngo")
    claimed_qty_kg: Mapped[float] = mapped_column(Float, nullable=False, default=0.0, server_default="0")
    slot_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    claim_day_ist: Mapped[str | None] = mapped_column(String(10), nullable=True, index=True)
    is_paid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    unit_price_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    total_amount_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    payment_status: Mapped[str] = mapped_column(String(24), nullable=False, default="NONE", server_default="NONE")
    eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ACTIVE", index=True)
    claimed_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    claim_deadline: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    arrived_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    end_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)


class Inspection(Base):
    __tablename__ = "inspections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), nullable=False, index=True)
    volunteer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    inspector_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    visual_ok: Mapped[bool] = mapped_column(Boolean, nullable=False)
    odour_ok: Mapped[bool] = mapped_column(Boolean, nullable=False)
    packaging_handling_ok: Mapped[bool] = mapped_column(Boolean, nullable=False)
    label_complete_ok: Mapped[bool] = mapped_column(Boolean, nullable=False)
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    temperature_ok: Mapped[bool] = mapped_column(Boolean, nullable=False)
    measured_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    fit_decision: Mapped[str] = mapped_column(String(32), nullable=False)  # FIT_TO_EAT | UNFIT_REJECT
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_photo_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    valid_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    voided_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class HandoverToken(Base):
    __tablename__ = "handover_tokens"
    __table_args__ = (
        CheckConstraint("attempts >= 0 AND attempts <= 5", name="ck_handover_tokens_attempts"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), nullable=False, index=True)
    volunteer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    receiver_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    otp_salt: Mapped[str] = mapped_column(String(64), nullable=False, default="", server_default="")
    code_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    superseded_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class Delivery(Base):
    __tablename__ = "deliveries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), nullable=False, unique=True)
    confirmed_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)  # COMPLETED | DELIVERY_FAILED
    received_weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    condition_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    distributed_qty_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    distribution_area: Mapped[str | None] = mapped_column(String(200), nullable=True)
    distributed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class ImpactEvent(Base):
    __tablename__ = "impact_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, unique=True)
    ngo_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    rescued_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_servings: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class Event(Base):
    __tablename__ = "events"

    sequence_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    donation_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    target_roles_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    target_org_ids_json: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    organization_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"), nullable=True, index=True)
    donation_id: Mapped[int | None] = mapped_column(ForeignKey("donations.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class LocationPing(Base):
    __tablename__ = "location_pings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"), nullable=False, index=True)
    volunteer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    consented_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int | None] = mapped_column(ForeignKey("donations.id"), nullable=True, index=True)
    actor_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    old_state: Mapped[str | None] = mapped_column(String(32), nullable=True)
    new_state: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)


class RescuePass(Base):
    """NGO-vetted walk-in dignity token (capped at 2 redemptions/day, 150m shop GPS lock)."""

    __tablename__ = "rescue_passes"
    __table_args__ = (
        CheckConstraint("daily_limit >= 1 AND daily_limit <= 2", name="ck_rescue_passes_daily_limit"),
        CheckConstraint("funded_balance_inr >= 0", name="ck_rescue_passes_balance_nonneg"),
        CheckConstraint("pin_attempts >= 0 AND pin_attempts <= 5", name="ck_rescue_passes_pin_attempts"),
        CheckConstraint("active_status IN ('ACTIVE', 'PAUSED', 'REVOKED')", name="ck_rescue_passes_status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    issuer_ngo_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    issued_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    beneficiary_alias: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    pin_salt: Mapped[str] = mapped_column(String(64), nullable=False)
    pin_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    pin_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    pin_locked_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    qr_pass_uuid: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    daily_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=2, server_default="2")
    home_lat: Mapped[float] = mapped_column(Float, nullable=False)
    home_lng: Mapped[float] = mapped_column(Float, nullable=False)
    funded_balance_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    active_status: Mapped[str] = mapped_column(String(24), nullable=False, default="ACTIVE", server_default="ACTIVE")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class UsedNonce(Base):
    """Single-use anti-replay store for HMAC-signed RescuePass QR tokens."""

    __tablename__ = "used_nonces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    nonce: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    purpose: Mapped[str] = mapped_column(String(32), nullable=False, default="rescue_pass", server_default="rescue_pass")
    rescue_pass_id: Mapped[int | None] = mapped_column(ForeignKey("rescue_passes.id"), nullable=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    consumed_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class PassRedemption(Base):
    """Shop-counter RescuePass redemption audit trail with 150m GPS lock & daily quota tracking."""

    __tablename__ = "pass_redemptions"
    __table_args__ = (
        CheckConstraint("qty_kg > 0 AND qty_kg <= 1.5", name="ck_pass_redemptions_qty"),
        CheckConstraint("amount_inr >= 0", name="ck_pass_redemptions_amt"),
        CheckConstraint("distance_meters >= 0 AND distance_meters <= 150.0", name="ck_pass_redemptions_gps_lock"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rescue_pass_id: Mapped[int] = mapped_column(ForeignKey("rescue_passes.id"), nullable=False, index=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    shop_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    scanner_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    nonce_id: Mapped[int] = mapped_column(ForeignKey("used_nonces.id"), nullable=False, unique=True)
    qty_kg: Mapped[float] = mapped_column(Float, nullable=False)
    amount_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    scanner_lat: Mapped[float] = mapped_column(Float, nullable=False)
    scanner_lng: Mapped[float] = mapped_column(Float, nullable=False)
    distance_meters: Mapped[float] = mapped_column(Float, nullable=False)
    redemption_day_ist: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)


class WalletTransaction(Base):
    """Single-gateway escrow, 5-8% platform fee, nightly 11 PM UPI payout batch & refund ledger."""

    __tablename__ = "wallet_transactions"
    __table_args__ = (
        CheckConstraint(
            "payment_mode IN ('demo_gateway', 'mvp_counter_upi', 'pg_automated', 'free_bypass')",
            name="ck_wallet_payment_mode",
        ),
        CheckConstraint("gross_amt >= 0", name="ck_wallet_gross_nonneg"),
        CheckConstraint("platform_fee >= 0 AND platform_fee <= gross_amt", name="ck_wallet_fee_bounds"),
        CheckConstraint("net_payout >= 0 AND net_payout <= gross_amt", name="ck_wallet_net_bounds"),
        CheckConstraint(
            "status IN ('FREE_BYPASS', 'ORDER_CREATED', 'ESCROW_HELD', 'PAYOUT_QUEUED', 'PAID_OUT', 'REFUND_QUEUED', 'REFUNDED', 'FAILED')",
            name="ck_wallet_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[int | None] = mapped_column(ForeignKey("claims.id"), nullable=True, index=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    payer_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    dest_shop_org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False, index=True)
    payment_mode: Mapped[str] = mapped_column(String(24), nullable=False)
    pg_order_id: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True)
    pg_payment_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    pg_event_id: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True)
    idempotency_key: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    gross_amt: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    platform_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    net_payout: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    batch_payout_id: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    refund_ref: Mapped[str | None] = mapped_column(String(120), nullable=True, unique=True)
    escrow_released_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    paid_out_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    refunded_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class FssaiSchedule2Log(Base):
    """12-field FSSAI Surplus Food Distribution Regulations (2019) Schedule-II tamper-hashed record."""

    __tablename__ = "fssai_schedule2_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[int | None] = mapped_column(ForeignKey("claims.id"), nullable=True, unique=True, index=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    donor_details: Mapped[str] = mapped_column(Text, nullable=False)
    ngo_receiver_details: Mapped[str] = mapped_column(Text, nullable=False)
    donation_date_ist: Mapped[str] = mapped_column(String(32), nullable=False)
    food_item_name: Mapped[str] = mapped_column(String(160), nullable=False)
    batch_number: Mapped[str] = mapped_column(String(80), nullable=False)
    mfg_or_prepared_date: Mapped[str] = mapped_column(String(32), nullable=False)
    best_before_expiry: Mapped[str] = mapped_column(String(32), nullable=False)
    qty_donated_kg: Mapped[float] = mapped_column(Float, nullable=False)
    food_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    qty_distributed_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    distribution_area: Mapped[str | None] = mapped_column(String(200), nullable=True)
    distribution_date_ist: Mapped[str | None] = mapped_column(String(32), nullable=True)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    pdf_storage_path: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class SponsorshipInquiry(Base):
    """Public zero-login sponsorship inquiries (honeypot + Turnstile + IP rate-limited)."""

    __tablename__ = "sponsorship_inquiries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name_or_company: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    interest_tier: Mapped[str] = mapped_column(String(80), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    client_ip_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    turnstile_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    email_delivery_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)


class MandiPriceCeiling(Base):
    """Configurable local weekly wholesale/mandi retail benchmark per category."""

    __tablename__ = "mandi_price_ceilings"
    __table_args__ = (
        CheckConstraint("max_retail_per_kg_inr > 0", name="ck_mandi_ceiling_pos"),
        UniqueConstraint("category", "item_name", "city_zone", name="uq_mandi_item_zone"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    item_name: Mapped[str] = mapped_column(String(120), nullable=False)
    max_retail_per_kg_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    city_zone: Mapped[str] = mapped_column(String(120), nullable=False, default="Bengaluru", server_default="Bengaluru")
    effective_week: Mapped[str] = mapped_column(String(16), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class PriceFlag(Base):
    """1-tap community/NGO flag on suspicious inflated retail baselines."""

    __tablename__ = "price_flags"
    __table_args__ = (
        UniqueConstraint("donation_id", "reporter_user_id", name="uq_price_flag_per_user"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    donation_id: Mapped[int] = mapped_column(ForeignKey("donations.id"), nullable=False, index=True)
    reporter_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    reason: Mapped[str] = mapped_column(String(240), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class AuditLog(Base):
    """Append-only security & compliance log (protected by DB BEFORE UPDATE/DELETE triggers)."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        CheckConstraint("severity IN ('INFO', 'WARN', 'HIGH', 'CRITICAL')", name="ck_audit_logs_severity"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="INFO", server_default="INFO")
    actor_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    actor_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    target_table: Mapped[str | None] = mapped_column(String(64), nullable=True)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    donation_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict, server_default="{}")
    entry_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False, index=True)


class MediaBlob(Base):
    """PostgreSQL/SQLite persistence for sanitized images so uploads survive ephemeral container restarts."""

    __tablename__ = "media_blobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    path_key: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    content_type: Mapped[str] = mapped_column(String(64), nullable=False)
    data_bytes: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
