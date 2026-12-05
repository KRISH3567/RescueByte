"""v2_hardened_rescuebyte: 2-login RBAC, 0-40% price cap, RescuePass, PG escrow/payouts, FSSAI Schedule-II, triggers & PostGIS

Revision ID: b7e2c1a94d10
Revises: 20bb76468bfc
Create Date: 2026-12-04 17:32:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.db.models
from app.db.hardening import POSTGRES_HARDENING_STATEMENTS, SQLITE_TRIGGERS


revision: str = "b7e2c1a94d10"
down_revision: Union[str, Sequence[str], None] = "20bb76468bfc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name

    # 1. Internal single-row transactional guard (SQLite anti-escalation parity with PG SET LOCAL)
    op.create_table(
        "_admin_tx_guard",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("active", sa.Integer(), nullable=False, server_default="0"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.execute(sa.text("INSERT INTO _admin_tx_guard (id, active) VALUES (1, 0);"))

    # 2. Upgrade organizations
    with op.batch_alter_table("organizations", schema=None) as batch_op:
        batch_op.add_column(sa.Column("account_subtype", sa.String(length=32), nullable=False, server_default="shop_hotel"))
        batch_op.add_column(sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("fssai_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("wishlist_categories", sa.JSON(), nullable=False, server_default="[]"))
        batch_op.add_column(sa.Column("payout_upi_id", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("payout_bank_ifsc", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("payouts_paused", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.create_check_constraint(
            "ck_organizations_subtype",
            "account_subtype IN ('shop_hotel', 'home_donor', 'verified_ngo', 'buy_and_donate', 'individual_buyer', 'platform')",
        )
        batch_op.create_check_constraint("ck_organizations_capacity_nonneg", "capacity_kg >= 0")

    # 3. Upgrade users
    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.add_column(sa.Column("login_role", sa.String(length=32), nullable=False, server_default="donor"))
        batch_op.add_column(sa.Column("account_subtype", sa.String(length=32), nullable=False, server_default="shop_hotel"))
        batch_op.add_column(sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.create_check_constraint("ck_users_login_role", "login_role IN ('donor', 'receiver', 'admin')")
        batch_op.create_check_constraint(
            "ck_users_account_subtype",
            "account_subtype IN ('shop_hotel', 'home_donor', 'verified_ngo', 'buy_and_donate', 'individual_buyer', 'admin')",
        )

    # Backfill organization & user subtypes safely from legacy roles before triggers attach
    op.execute(
        sa.text(
            "UPDATE organizations SET "
            "account_subtype = CASE org_type WHEN 'NGO' THEN 'verified_ngo' WHEN 'PLATFORM' THEN 'platform' ELSE 'shop_hotel' END, "
            "is_verified = CASE WHEN verified_status = 'VERIFIED' THEN TRUE ELSE FALSE END, "
            "fssai_verified = CASE WHEN verified_status = 'VERIFIED' AND fssai_number IS NOT NULL THEN TRUE ELSE FALSE END;"
        )
        if dialect == "postgresql"
        else sa.text(
            "UPDATE organizations SET "
            "account_subtype = CASE org_type WHEN 'NGO' THEN 'verified_ngo' WHEN 'PLATFORM' THEN 'platform' ELSE 'shop_hotel' END, "
            "is_verified = CASE WHEN verified_status = 'VERIFIED' THEN 1 ELSE 0 END, "
            "fssai_verified = CASE WHEN verified_status = 'VERIFIED' AND fssai_number IS NOT NULL THEN 1 ELSE 0 END;"
        )
    )
    op.execute(
        sa.text(
            "UPDATE users SET "
            "login_role = CASE WHEN role IN ('ADMIN', 'DEMO_OPERATOR') THEN 'admin' WHEN role IN ('NGO_COORDINATOR', 'BUYER', 'RECEIVER') THEN 'receiver' ELSE 'donor' END, "
            "account_subtype = CASE WHEN role IN ('ADMIN', 'DEMO_OPERATOR') THEN 'admin' WHEN role = 'NGO_COORDINATOR' THEN 'verified_ngo' ELSE 'shop_hotel' END, "
            "is_verified = TRUE;"
        )
        if dialect == "postgresql"
        else sa.text(
            "UPDATE users SET "
            "login_role = CASE WHEN role IN ('ADMIN', 'DEMO_OPERATOR') THEN 'admin' WHEN role IN ('NGO_COORDINATOR', 'BUYER', 'RECEIVER') THEN 'receiver' ELSE 'donor' END, "
            "account_subtype = CASE WHEN role IN ('ADMIN', 'DEMO_OPERATOR') THEN 'admin' WHEN role = 'NGO_COORDINATOR' THEN 'verified_ngo' ELSE 'shop_hotel' END, "
            "is_verified = 1;"
        )
    )

    # 4. Upgrade donations (0-40% cap, inventory remaining_kg, visibility, routing_mode, decay)
    with op.batch_alter_table("donations", schema=None) as batch_op:
        batch_op.add_column(sa.Column("remaining_kg", sa.Float(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("slot_size_kg", sa.Float(), nullable=False, server_default="1.0"))
        batch_op.add_column(sa.Column("retail_price", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"))
        batch_op.add_column(sa.Column("asking_price", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"))
        batch_op.add_column(sa.Column("ocr_mrp", sa.Numeric(precision=12, scale=2), nullable=True))
        batch_op.add_column(sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"))
        batch_op.add_column(sa.Column("visibility", sa.String(length=24), nullable=False, server_default="all_buyers"))
        batch_op.add_column(sa.Column("routing_mode", sa.String(length=24), nullable=False, server_default="bulk_ngo"))
        batch_op.add_column(sa.Column("auto_free_optin", sa.Boolean(), nullable=False, server_default=sa.true()))
        batch_op.add_column(sa.Column("decay_stage", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("priority_ngo_until", app.db.models.UTCDateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("disposal_route", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("price_flag_count", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("is_price_flagged", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.create_check_constraint("ck_donations_weight_pos", "weight_kg > 0")
        batch_op.create_check_constraint("ck_donations_remaining_kg", "remaining_kg >= 0 AND remaining_kg <= weight_kg")
        batch_op.create_check_constraint("ck_donations_retail_nonneg", "retail_price >= 0")
        batch_op.create_check_constraint("ck_donations_asking_nonneg", "asking_price >= 0")
        batch_op.create_check_constraint("ck_donations_price_cap", "asking_price <= ROUND(retail_price * 0.40, 2)")
        batch_op.create_check_constraint(
            "ck_donations_ocr_mrp_cap",
            "ocr_mrp IS NULL OR (ocr_mrp > 0 AND asking_price <= ROUND(ocr_mrp * 0.40, 2))",
        )
        batch_op.create_check_constraint("ck_donations_visibility", "visibility IN ('ngo_only', 'all_buyers')")
        batch_op.create_check_constraint("ck_donations_routing_mode", "routing_mode IN ('walkin_micro', 'bulk_ngo')")
        batch_op.create_check_constraint("ck_donations_decay_stage", "decay_stage IN (0, 1, 2)")

    op.execute(
        sa.text(
            "UPDATE donations SET "
            "remaining_kg = CASE WHEN status IN ('DRAFT', 'PENDING_REVIEW', 'AVAILABLE') THEN weight_kg ELSE 0 END, "
            "routing_mode = CASE WHEN weight_kg < 10 THEN 'walkin_micro' ELSE 'bulk_ngo' END;"
        )
    )

    # 5. Upgrade claims, inspections, handover_tokens
    with op.batch_alter_table("claims", schema=None) as batch_op:
        batch_op.drop_index("uq_claims_active_donation")
        batch_op.add_column(sa.Column("receiver_user_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("claim_intent", sa.String(length=24), nullable=False, server_default="ngo"))
        batch_op.add_column(sa.Column("claimed_qty_kg", sa.Float(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("slot_count", sa.Integer(), nullable=False, server_default="1"))
        batch_op.add_column(sa.Column("claim_day_ist", sa.String(length=10), nullable=True))
        batch_op.add_column(sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("unit_price_inr", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"))
        batch_op.add_column(sa.Column("total_amount_inr", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"))
        batch_op.add_column(sa.Column("payment_status", sa.String(length=24), nullable=False, server_default="NONE"))
        batch_op.create_foreign_key("fk_claims_receiver_user", "users", ["receiver_user_id"], ["id"])
        batch_op.create_index(batch_op.f("ix_claims_receiver_user_id"), ["receiver_user_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_claims_claim_day_ist"), ["claim_day_ist"], unique=False)
        batch_op.create_index(
            "uq_claims_active_donation",
            ["donation_id"],
            unique=True,
            sqlite_where=sa.text("status = 'ACTIVE' AND claim_intent = 'ngo'"),
            postgresql_where=sa.text("status = 'ACTIVE' AND claim_intent = 'ngo'"),
        )
        batch_op.create_check_constraint(
            "ck_claims_intent",
            "claim_intent IN ('ngo', 'buy_donate', 'personal', 'rescue_pass')",
        )
        batch_op.create_check_constraint("ck_claims_qty_nonneg", "claimed_qty_kg >= 0")
        batch_op.create_check_constraint("ck_claims_slot_count", "slot_count >= 1")
        batch_op.create_check_constraint(
            "ck_claims_payment_status",
            "payment_status IN ('NONE', 'PENDING', 'ESCROW_HELD', 'SETTLED', 'REFUNDED', 'FAILED')",
        )

    with op.batch_alter_table("inspections", schema=None) as batch_op:
        batch_op.add_column(sa.Column("inspector_user_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key("fk_inspections_inspector_user", "users", ["inspector_user_id"], ["id"])
        batch_op.create_index(batch_op.f("ix_inspections_inspector_user_id"), ["inspector_user_id"], unique=False)

    with op.batch_alter_table("handover_tokens", schema=None) as batch_op:
        batch_op.add_column(sa.Column("receiver_user_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("otp_salt", sa.String(length=64), nullable=False, server_default=""))
        batch_op.create_foreign_key("fk_handover_tokens_receiver_user", "users", ["receiver_user_id"], ["id"])
        batch_op.create_index(batch_op.f("ix_handover_tokens_receiver_user_id"), ["receiver_user_id"], unique=False)
        batch_op.create_check_constraint("ck_handover_tokens_attempts", "attempts >= 0 AND attempts <= 5")

    # 6. Create rescue_passes
    op.create_table(
        "rescue_passes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("issuer_ngo_org_id", sa.Integer(), nullable=False),
        sa.Column("issued_by_user_id", sa.Integer(), nullable=False),
        sa.Column("beneficiary_alias", sa.String(length=120), nullable=False),
        sa.Column("phone_hash", sa.String(length=64), nullable=False),
        sa.Column("pin_salt", sa.String(length=64), nullable=False),
        sa.Column("pin_hash", sa.String(length=128), nullable=False),
        sa.Column("pin_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("pin_locked_until", app.db.models.UTCDateTime(timezone=True), nullable=True),
        sa.Column("qr_pass_uuid", sa.String(length=64), nullable=False),
        sa.Column("daily_limit", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("home_lat", sa.Float(), nullable=False),
        sa.Column("home_lng", sa.Float(), nullable=False),
        sa.Column("funded_balance_inr", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"),
        sa.Column("active_status", sa.String(length=24), nullable=False, server_default="ACTIVE"),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint("daily_limit >= 1 AND daily_limit <= 2", name="ck_rescue_passes_daily_limit"),
        sa.CheckConstraint("funded_balance_inr >= 0", name="ck_rescue_passes_balance_nonneg"),
        sa.CheckConstraint("pin_attempts >= 0 AND pin_attempts <= 5", name="ck_rescue_passes_pin_attempts"),
        sa.CheckConstraint("active_status IN ('ACTIVE', 'PAUSED', 'REVOKED')", name="ck_rescue_passes_status"),
        sa.ForeignKeyConstraint(["issued_by_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["issuer_ngo_org_id"], ["organizations.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("phone_hash"),
        sa.UniqueConstraint("qr_pass_uuid"),
    )
    with op.batch_alter_table("rescue_passes", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_rescue_passes_issuer_ngo_org_id"), ["issuer_ngo_org_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_rescue_passes_phone_hash"), ["phone_hash"], unique=True)
        batch_op.create_index(batch_op.f("ix_rescue_passes_qr_pass_uuid"), ["qr_pass_uuid"], unique=True)

    # 7. Create used_nonces
    op.create_table(
        "used_nonces",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("nonce", sa.String(length=128), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False, server_default="rescue_pass"),
        sa.Column("rescue_pass_id", sa.Integer(), nullable=True),
        sa.Column("expires_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["rescue_pass_id"], ["rescue_passes.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("nonce"),
    )
    with op.batch_alter_table("used_nonces", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_used_nonces_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_used_nonces_nonce"), ["nonce"], unique=True)
        batch_op.create_index(batch_op.f("ix_used_nonces_rescue_pass_id"), ["rescue_pass_id"], unique=False)

    # 8. Create pass_redemptions
    op.create_table(
        "pass_redemptions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("rescue_pass_id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("shop_org_id", sa.Integer(), nullable=False),
        sa.Column("scanner_user_id", sa.Integer(), nullable=False),
        sa.Column("nonce_id", sa.Integer(), nullable=False),
        sa.Column("qty_kg", sa.Float(), nullable=False),
        sa.Column("amount_inr", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"),
        sa.Column("scanner_lat", sa.Float(), nullable=False),
        sa.Column("scanner_lng", sa.Float(), nullable=False),
        sa.Column("distance_meters", sa.Float(), nullable=False),
        sa.Column("redemption_day_ist", sa.String(length=10), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint("qty_kg > 0 AND qty_kg <= 1.5", name="ck_pass_redemptions_qty"),
        sa.CheckConstraint("amount_inr >= 0", name="ck_pass_redemptions_amt"),
        sa.CheckConstraint("distance_meters >= 0 AND distance_meters <= 150.0", name="ck_pass_redemptions_gps_lock"),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"]),
        sa.ForeignKeyConstraint(["nonce_id"], ["used_nonces.id"]),
        sa.ForeignKeyConstraint(["rescue_pass_id"], ["rescue_passes.id"]),
        sa.ForeignKeyConstraint(["scanner_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["shop_org_id"], ["organizations.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("nonce_id"),
    )
    with op.batch_alter_table("pass_redemptions", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_pass_redemptions_created_at"), ["created_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_pass_redemptions_donation_id"), ["donation_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_pass_redemptions_redemption_day_ist"), ["redemption_day_ist"], unique=False)
        batch_op.create_index(batch_op.f("ix_pass_redemptions_rescue_pass_id"), ["rescue_pass_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_pass_redemptions_shop_org_id"), ["shop_org_id"], unique=False)

    # 9. Create wallet_transactions
    op.create_table(
        "wallet_transactions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("claim_id", sa.Integer(), nullable=True),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("payer_user_id", sa.Integer(), nullable=True),
        sa.Column("dest_shop_org_id", sa.Integer(), nullable=False),
        sa.Column("payment_mode", sa.String(length=24), nullable=False),
        sa.Column("pg_order_id", sa.String(length=120), nullable=True),
        sa.Column("pg_payment_id", sa.String(length=120), nullable=True),
        sa.Column("pg_event_id", sa.String(length=120), nullable=True),
        sa.Column("idempotency_key", sa.String(length=120), nullable=False),
        sa.Column("gross_amt", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("platform_fee", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"),
        sa.Column("net_payout", sa.Numeric(precision=12, scale=2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("batch_payout_id", sa.String(length=120), nullable=True),
        sa.Column("refund_ref", sa.String(length=120), nullable=True),
        sa.Column("escrow_released_at", app.db.models.UTCDateTime(timezone=True), nullable=True),
        sa.Column("paid_out_at", app.db.models.UTCDateTime(timezone=True), nullable=True),
        sa.Column("refunded_at", app.db.models.UTCDateTime(timezone=True), nullable=True),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "payment_mode IN ('demo_gateway', 'mvp_counter_upi', 'pg_automated', 'free_bypass')",
            name="ck_wallet_payment_mode",
        ),
        sa.CheckConstraint("gross_amt >= 0", name="ck_wallet_gross_nonneg"),
        sa.CheckConstraint("platform_fee >= 0 AND platform_fee <= gross_amt", name="ck_wallet_fee_bounds"),
        sa.CheckConstraint("net_payout >= 0 AND net_payout <= gross_amt", name="ck_wallet_net_bounds"),
        sa.CheckConstraint(
            "status IN ('FREE_BYPASS', 'ORDER_CREATED', 'ESCROW_HELD', 'PAYOUT_QUEUED', 'PAID_OUT', 'REFUND_QUEUED', 'REFUNDED', 'FAILED')",
            name="ck_wallet_status",
        ),
        sa.ForeignKeyConstraint(["claim_id"], ["claims.id"]),
        sa.ForeignKeyConstraint(["dest_shop_org_id"], ["organizations.id"]),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"]),
        sa.ForeignKeyConstraint(["payer_user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("idempotency_key"),
        sa.UniqueConstraint("pg_event_id"),
        sa.UniqueConstraint("pg_order_id"),
        sa.UniqueConstraint("refund_ref"),
    )
    with op.batch_alter_table("wallet_transactions", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_wallet_transactions_batch_payout_id"), ["batch_payout_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_wallet_transactions_claim_id"), ["claim_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_wallet_transactions_created_at"), ["created_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_wallet_transactions_dest_shop_org_id"), ["dest_shop_org_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_wallet_transactions_donation_id"), ["donation_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_wallet_transactions_status"), ["status"], unique=False)

    # 10. Create fssai_schedule2_logs
    op.create_table(
        "fssai_schedule2_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("claim_id", sa.Integer(), nullable=True),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("donor_details", sa.Text(), nullable=False),
        sa.Column("ngo_receiver_details", sa.Text(), nullable=False),
        sa.Column("donation_date_ist", sa.String(length=32), nullable=False),
        sa.Column("food_item_name", sa.String(length=160), nullable=False),
        sa.Column("batch_number", sa.String(length=80), nullable=False),
        sa.Column("mfg_or_prepared_date", sa.String(length=32), nullable=False),
        sa.Column("best_before_expiry", sa.String(length=32), nullable=False),
        sa.Column("qty_donated_kg", sa.Float(), nullable=False),
        sa.Column("food_temp_c", sa.Float(), nullable=True),
        sa.Column("qty_distributed_kg", sa.Float(), nullable=True),
        sa.Column("distribution_area", sa.String(length=200), nullable=True),
        sa.Column("distribution_date_ist", sa.String(length=32), nullable=True),
        sa.Column("content_sha256", sa.String(length=64), nullable=False),
        sa.Column("pdf_storage_path", sa.String(length=255), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["claim_id"], ["claims.id"]),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("claim_id"),
    )
    with op.batch_alter_table("fssai_schedule2_logs", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_fssai_schedule2_logs_claim_id"), ["claim_id"], unique=True)
        batch_op.create_index(batch_op.f("ix_fssai_schedule2_logs_donation_id"), ["donation_id"], unique=False)

    # 11. Create sponsorship_inquiries
    op.create_table(
        "sponsorship_inquiries",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name_or_company", sa.String(length=160), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("interest_tier", sa.String(length=80), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("client_ip_hash", sa.String(length=64), nullable=False),
        sa.Column("turnstile_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("email_delivery_mode", sa.String(length=32), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("sponsorship_inquiries", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_sponsorship_inquiries_client_ip_hash"), ["client_ip_hash"], unique=False)
        batch_op.create_index(batch_op.f("ix_sponsorship_inquiries_created_at"), ["created_at"], unique=False)

    # 12. Create mandi_price_ceilings and price_flags
    op.create_table(
        "mandi_price_ceilings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("item_name", sa.String(length=120), nullable=False),
        sa.Column("max_retail_per_kg_inr", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("city_zone", sa.String(length=120), nullable=False, server_default="Bengaluru"),
        sa.Column("effective_week", sa.String(length=16), nullable=False),
        sa.Column("updated_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint("max_retail_per_kg_inr > 0", name="ck_mandi_ceiling_pos"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("category", "item_name", "city_zone", name="uq_mandi_item_zone"),
    )
    with op.batch_alter_table("mandi_price_ceilings", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_mandi_price_ceilings_category"), ["category"], unique=False)

    op.create_table(
        "price_flags",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("reporter_user_id", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(length=240), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"]),
        sa.ForeignKeyConstraint(["reporter_user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("donation_id", "reporter_user_id", name="uq_price_flag_per_user"),
    )
    with op.batch_alter_table("price_flags", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_price_flags_donation_id"), ["donation_id"], unique=False)

    # 13. Create append-only audit_logs
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="INFO"),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("actor_role", sa.String(length=32), nullable=True),
        sa.Column("target_table", sa.String(length=64), nullable=True),
        sa.Column("target_id", sa.String(length=64), nullable=True),
        sa.Column("donation_id", sa.Integer(), nullable=True),
        sa.Column("details_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("entry_sha256", sa.String(length=64), nullable=False),
        sa.Column("created_at", app.db.models.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint("severity IN ('INFO', 'WARN', 'HIGH', 'CRITICAL')", name="ck_audit_logs_severity"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("audit_logs", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_audit_logs_actor_user_id"), ["actor_user_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_audit_logs_created_at"), ["created_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_audit_logs_donation_id"), ["donation_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_audit_logs_event_type"), ["event_type"], unique=False)

    # 14. Install dialect-specific triggers & PostGIS GIST spatial indexes
    if dialect == "postgresql":
        for stmt in POSTGRES_HARDENING_STATEMENTS:
            op.execute(sa.text(stmt))
    elif dialect == "sqlite":
        for stmt in SQLITE_TRIGGERS:
            op.execute(sa.text(stmt))


def downgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name

    if dialect == "postgresql":
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_orgs_no_verify_escalation ON organizations;"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_users_no_role_escalation ON users;"))
        op.execute(sa.text("DROP FUNCTION IF EXISTS fn_rescuebyte_audit_append_only();"))
        op.execute(sa.text("DROP FUNCTION IF EXISTS fn_rescuebyte_block_org_escalation();"))
        op.execute(sa.text("DROP FUNCTION IF EXISTS fn_rescuebyte_block_user_escalation();"))
        op.execute(sa.text("DROP INDEX IF EXISTS ix_rescue_passes_home_geog;"))
        op.execute(sa.text("DROP INDEX IF EXISTS ix_donations_pickup_geog;"))
        op.execute(sa.text("DROP INDEX IF EXISTS ix_organizations_geog;"))
    elif dialect == "sqlite":
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_audit_logs_no_update;"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_orgs_no_verify_escalation;"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS trg_users_no_role_escalation;"))

    op.drop_table("audit_logs")
    op.drop_table("price_flags")
    op.drop_table("mandi_price_ceilings")
    op.drop_table("sponsorship_inquiries")
    op.drop_table("fssai_schedule2_logs")
    op.drop_table("wallet_transactions")
    op.drop_table("pass_redemptions")
    op.drop_table("used_nonces")
    op.drop_table("rescue_passes")

    with op.batch_alter_table("handover_tokens", schema=None) as batch_op:
        batch_op.drop_constraint("ck_handover_tokens_attempts", type_="check")
        batch_op.drop_index(batch_op.f("ix_handover_tokens_receiver_user_id"))
        batch_op.drop_constraint("fk_handover_tokens_receiver_user", type_="foreignkey")
        batch_op.drop_column("otp_salt")
        batch_op.drop_column("receiver_user_id")

    with op.batch_alter_table("inspections", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_inspections_inspector_user_id"))
        batch_op.drop_constraint("fk_inspections_inspector_user", type_="foreignkey")
        batch_op.drop_column("inspector_user_id")

    with op.batch_alter_table("claims", schema=None) as batch_op:
        batch_op.drop_constraint("ck_claims_payment_status", type_="check")
        batch_op.drop_constraint("ck_claims_slot_count", type_="check")
        batch_op.drop_constraint("ck_claims_qty_nonneg", type_="check")
        batch_op.drop_constraint("ck_claims_intent", type_="check")
        batch_op.drop_index("uq_claims_active_donation")
        batch_op.drop_index(batch_op.f("ix_claims_claim_day_ist"))
        batch_op.drop_index(batch_op.f("ix_claims_receiver_user_id"))
        batch_op.drop_constraint("fk_claims_receiver_user", type_="foreignkey")
        batch_op.drop_column("payment_status")
        batch_op.drop_column("total_amount_inr")
        batch_op.drop_column("unit_price_inr")
        batch_op.drop_column("is_paid")
        batch_op.drop_column("claim_day_ist")
        batch_op.drop_column("slot_count")
        batch_op.drop_column("claimed_qty_kg")
        batch_op.drop_column("claim_intent")
        batch_op.drop_column("receiver_user_id")
        batch_op.create_index("uq_claims_active_donation", ["donation_id"], unique=True, sqlite_where=sa.text("status = 'ACTIVE'"))

    with op.batch_alter_table("donations", schema=None) as batch_op:
        batch_op.drop_constraint("ck_donations_decay_stage", type_="check")
        batch_op.drop_constraint("ck_donations_routing_mode", type_="check")
        batch_op.drop_constraint("ck_donations_visibility", type_="check")
        batch_op.drop_constraint("ck_donations_ocr_mrp_cap", type_="check")
        batch_op.drop_constraint("ck_donations_price_cap", type_="check")
        batch_op.drop_constraint("ck_donations_asking_nonneg", type_="check")
        batch_op.drop_constraint("ck_donations_retail_nonneg", type_="check")
        batch_op.drop_constraint("ck_donations_remaining_kg", type_="check")
        batch_op.drop_constraint("ck_donations_weight_pos", type_="check")
        batch_op.drop_column("is_price_flagged")
        batch_op.drop_column("price_flag_count")
        batch_op.drop_column("disposal_route")
        batch_op.drop_column("priority_ngo_until")
        batch_op.drop_column("decay_stage")
        batch_op.drop_column("auto_free_optin")
        batch_op.drop_column("routing_mode")
        batch_op.drop_column("visibility")
        batch_op.drop_column("currency")
        batch_op.drop_column("ocr_mrp")
        batch_op.drop_column("asking_price")
        batch_op.drop_column("retail_price")
        batch_op.drop_column("slot_size_kg")
        batch_op.drop_column("remaining_kg")

    with op.batch_alter_table("users", schema=None) as batch_op:
        batch_op.drop_constraint("ck_users_account_subtype", type_="check")
        batch_op.drop_constraint("ck_users_login_role", type_="check")
        batch_op.drop_column("is_verified")
        batch_op.drop_column("account_subtype")
        batch_op.drop_column("login_role")

    with op.batch_alter_table("organizations", schema=None) as batch_op:
        batch_op.drop_constraint("ck_organizations_capacity_nonneg", type_="check")
        batch_op.drop_constraint("ck_organizations_subtype", type_="check")
        batch_op.drop_column("payouts_paused")
        batch_op.drop_column("payout_bank_ifsc")
        batch_op.drop_column("payout_upi_id")
        batch_op.drop_column("wishlist_categories")
        batch_op.drop_column("fssai_verified")
        batch_op.drop_column("is_verified")
        batch_op.drop_column("account_subtype")

    op.drop_table("_admin_tx_guard")
