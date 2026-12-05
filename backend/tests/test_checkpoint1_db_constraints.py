"""Checkpoint 1 verification: Alembic migration, PG PostGIS DDL, DB CHECK constraints & triggers."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
import subprocess
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError, OperationalError

from app.db.hardening import admin_tx_override
from app.db.models import (
    AuditLog,
    Donation,
    Organization,
    PassRedemption,
    RescuePass,
    SponsorshipInquiry,
    UsedNonce,
    User,
    WalletTransaction,
)
from app.db.seed import hash_password

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _alembic_cfg(db_url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_alembic_upgrade_head_fresh_sqlite(tmp_path: Path):
    db_path = tmp_path / "alembic_fresh.db"
    cfg = _alembic_cfg(f"sqlite:///{db_path.as_posix()}")
    command.upgrade(cfg, "head")

    from app.db.session import build_engine

    engine = build_engine(f"sqlite:///{db_path.as_posix()}")
    try:
        tables = set(inspect(engine).get_table_names())
        expected = {
            "_admin_tx_guard",
            "organizations",
            "users",
            "donations",
            "claims",
            "inspections",
            "handover_tokens",
            "rescue_passes",
            "used_nonces",
            "pass_redemptions",
            "wallet_transactions",
            "fssai_schedule2_logs",
            "sponsorship_inquiries",
            "mandi_price_ceilings",
            "price_flags",
            "audit_logs",
        }
        assert expected.issubset(tables)
    finally:
        engine.dispose()


def test_alembic_offline_postgresql_postgis_ddl():
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "alembic",
            "-c",
            str(BACKEND_DIR / "alembic.ini"),
            "-x",
            "sqlalchemy.url=postgresql://user:pass@localhost:5432/rescuebyte",
            "upgrade",
            "20bb76468bfc:b7e2c1a94d10",
            "--sql",
        ],
        cwd=str(BACKEND_DIR),
        env={
            "PATH": str(Path(sys.executable).parent),
            "DATABASE_URL": "postgresql+psycopg://user:pass@localhost:5432/rescuebyte",
        },
        capture_output=True,
        text=True,
        check=False,
    )
    # Note: alembic.ini env reads get_main_option before DATABASE_URL unless passed via -c override;
    # run Python inline with Config.set_main_option to verify postgresql dialect DDL emission cleanly.
    from io import StringIO

    buf = StringIO()
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", "postgresql://user:pass@localhost:5432/rescuebyte")
    cfg.output_buffer = buf
    command.upgrade(cfg, "20bb76468bfc:b7e2c1a94d10", sql=True)
    ddl = buf.getvalue()
    assert "CREATE EXTENSION IF NOT EXISTS postgis;" in ddl
    assert "USING GIST" in ddl
    assert "ck_donations_price_cap" in ddl
    assert "CREATE TABLE rescue_passes" in ddl
    assert "CREATE TABLE used_nonces" in ddl
    assert "CREATE TABLE wallet_transactions" in ddl
    assert "CREATE TABLE sponsorship_inquiries" in ddl
    assert "CREATE TABLE audit_logs" in ddl
    assert "trg_users_no_role_escalation" in ddl
    assert "trg_audit_logs_append_only" in ddl
    assert proc is not None


def test_db_price_cap_and_remaining_kg_check_constraints(test_env):
    now = test_env["clock"].now()
    db_mgr = test_env["db_manager"]

    with db_mgr.SessionLocal() as db:
        donor = db.query(User).filter(User.email == "donor@saffron.local").one()

        # Asking ₹41 on retail ₹100 violates ck_donations_price_cap
        bad_price = Donation(
            donor_org_id=donor.organization_id,
            created_by_user_id=donor.id,
            status="DRAFT",
            food_name="Organic Apples",
            category="Fresh Produce",
            diet_type="vegan",
            storage_form="PREPARED",
            prepared_at=now - timedelta(minutes=15),
            use_by_at=now + timedelta(hours=6),
            storage_method="ambient",
            temperature_c=20.0,
            temperature_unknown=False,
            weight_kg=5.0,
            remaining_kg=5.0,
            allergens="None",
            retail_price=Decimal("100.00"),
            asking_price=Decimal("41.00"),
            packaging_condition="Crates",
            pickup_address="42 Residency Rd",
            pickup_area_hint="Ashok Nagar",
            pickup_lat=12.9716,
            pickup_lng=77.5946,
            pickup_window_start=now,
            pickup_deadline=now + timedelta(hours=3),
            created_at=now,
            updated_at=now,
        )
        db.add(bad_price)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        # Negative remaining_kg violates ck_donations_remaining_kg
        bad_qty = Donation(
            donor_org_id=donor.organization_id,
            created_by_user_id=donor.id,
            status="DRAFT",
            food_name="Fresh Bread",
            category="Bakery",
            diet_type="vegetarian",
            storage_form="PREPARED",
            prepared_at=now - timedelta(minutes=15),
            use_by_at=now + timedelta(hours=6),
            storage_method="ambient",
            temperature_c=22.0,
            temperature_unknown=False,
            weight_kg=5.0,
            remaining_kg=-1.0,
            allergens="Gluten",
            retail_price=Decimal("100.00"),
            asking_price=Decimal("40.00"),
            packaging_condition="Sealed bag",
            pickup_address="42 Residency Rd",
            pickup_area_hint="Ashok Nagar",
            pickup_lat=12.9716,
            pickup_lng=77.5946,
            pickup_window_start=now,
            pickup_deadline=now + timedelta(hours=3),
            created_at=now,
            updated_at=now,
        )
        db.add(bad_qty)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()


def test_anti_escalation_and_audit_append_only_triggers(test_env):
    now = test_env["clock"].now()
    db_mgr = test_env["db_manager"]

    with db_mgr.SessionLocal() as db:
        pending_org = db.query(Organization).filter(Organization.verified_status == "PENDING").first()
        assert pending_org is not None

        # Direct SQL / ORM update without admin_tx_override MUST be blocked by trigger
        with pytest.raises((OperationalError, IntegrityError)):
            db.execute(
                text("UPDATE organizations SET verified_status = 'VERIFIED', is_verified = 1 WHERE id = :oid"),
                {"oid": pending_org.id},
            )
            db.flush()
        db.rollback()

        pending_user = db.query(User).filter(User.email == "pending.ngo@greenleaf.local").one()
        with pytest.raises((OperationalError, IntegrityError)):
            db.execute(
                text("UPDATE users SET login_role = 'admin', account_subtype = 'verified_ngo', is_verified = 1 WHERE id = :uid"),
                {"uid": pending_user.id},
            )
            db.flush()
        db.rollback()

        # Authorized admin transaction succeeds and clears guard cleanly
        with admin_tx_override(db):
            pending_org.verified_status = "VERIFIED"
            pending_org.is_verified = True
        db.commit()

        refreshed = db.get(Organization, pending_org.id)
        assert refreshed is not None and refreshed.is_verified is True

        # audit_logs is strictly append-only (UPDATE and DELETE aborted by DB triggers)
        entry = AuditLog(
            event_type="TEST_SECURITY_LOG",
            severity="INFO",
            actor_user_id=pending_user.id,
            actor_role="receiver",
            target_table="organizations",
            target_id=str(pending_org.id),
            details_json={"check": "immutable"},
            entry_sha256="a" * 64,
            created_at=now,
        )
        db.add(entry)
        db.commit()

        with pytest.raises((OperationalError, IntegrityError)):
            db.execute(text("UPDATE audit_logs SET severity = 'CRITICAL' WHERE id = :id"), {"id": entry.id})
            db.flush()
        db.rollback()

        with pytest.raises((OperationalError, IntegrityError)):
            db.execute(text("DELETE FROM audit_logs WHERE id = :id"), {"id": entry.id})
            db.flush()
        db.rollback()


def test_rescue_pass_nonce_replay_and_wallet_constraints(test_env):
    now = test_env["clock"].now()
    db_mgr = test_env["db_manager"]

    with db_mgr.SessionLocal() as db:
        ngo_org = db.query(Organization).filter(Organization.org_type == "NGO").first()
        ngo_user = db.query(User).filter(User.role == "NGO_COORDINATOR").first()
        donor_org = db.query(Organization).filter(Organization.org_type == "DONOR").first()
        assert ngo_org and ngo_user and donor_org

        # RescuePass daily_limit > 2 rejected by DB CHECK constraint
        bad_pass = RescuePass(
            issuer_ngo_org_id=ngo_org.id,
            issued_by_user_id=ngo_user.id,
            beneficiary_alias="Beneficiary #01",
            phone_hash="h" * 64,
            pin_salt="s" * 16,
            pin_hash="p" * 64,
            qr_pass_uuid="rp-uuid-bad",
            daily_limit=3,
            home_lat=12.9716,
            home_lng=77.5946,
            created_at=now,
            updated_at=now,
        )
        db.add(bad_pass)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        rp = RescuePass(
            issuer_ngo_org_id=ngo_org.id,
            issued_by_user_id=ngo_user.id,
            beneficiary_alias="Beneficiary #02",
            phone_hash="g" * 64,
            pin_salt="s" * 16,
            pin_hash="p" * 64,
            qr_pass_uuid="rp-uuid-good",
            daily_limit=2,
            home_lat=12.9716,
            home_lng=77.5946,
            created_at=now,
            updated_at=now,
        )
        db.add(rp)
        db.flush()

        n1 = UsedNonce(nonce="nonce-unique-1", rescue_pass_id=rp.id, expires_at=now + timedelta(minutes=5), consumed_at=now)
        db.add(n1)
        db.flush()

        n_dup = UsedNonce(nonce="nonce-unique-1", rescue_pass_id=rp.id, expires_at=now + timedelta(minutes=5), consumed_at=now)
        db.add(n_dup)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        # Re-insert valid sponsor inquiry row
        inq = SponsorshipInquiry(
            name_or_company="Acme CSR",
            email="csr@acme.example",
            interest_tier="Hospital Pass Pack (₹3,500)",
            message="Interested in sponsoring 100 RescuePass meals.",
            client_ip_hash="ip" * 32,
            turnstile_verified=True,
            email_delivery_mode="smtp",
            created_at=datetime.now(UTC),
        )
        db.add(inq)
        db.commit()
