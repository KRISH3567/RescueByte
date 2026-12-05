"""Database-level invariants: anti-escalation triggers, append-only audit triggers, and PostGIS DDL."""

from collections.abc import Iterator
from contextlib import contextmanager
from threading import RLock

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

_sqlite_override_lock = RLock()


SQLITE_TRIGGERS: tuple[str, ...] = (
    # Ensure _admin_tx_guard exists with a single row (active = 0 by default)
    "INSERT OR IGNORE INTO _admin_tx_guard (id, active) VALUES (1, 0);",
    # Block unauthorized updates to users.login_role / account_subtype / is_verified
    "DROP TRIGGER IF EXISTS trg_users_no_role_escalation;",
    """
    CREATE TRIGGER trg_users_no_role_escalation
    BEFORE UPDATE ON users
    FOR EACH ROW
    WHEN (
        NEW.login_role != OLD.login_role
        OR NEW.account_subtype != OLD.account_subtype
        OR NEW.is_verified != OLD.is_verified
        OR NEW.role != OLD.role
    )
    AND NOT EXISTS (SELECT 1 FROM _admin_tx_guard WHERE id = 1 AND active = 1)
    BEGIN
        SELECT RAISE(ABORT, 'DB_PRIVILEGE_ESCALATION_BLOCKED: user role/verification can only be modified inside admin_tx_override');
    END;
    """,
    # Block unauthorized updates to organizations verification / type flags
    "DROP TRIGGER IF EXISTS trg_orgs_no_verify_escalation;",
    """
    CREATE TRIGGER trg_orgs_no_verify_escalation
    BEFORE UPDATE ON organizations
    FOR EACH ROW
    WHEN (
        NEW.verified_status != OLD.verified_status
        OR NEW.is_verified != OLD.is_verified
        OR NEW.fssai_verified != OLD.fssai_verified
        OR NEW.org_type != OLD.org_type
        OR NEW.account_subtype != OLD.account_subtype
    )
    AND NOT EXISTS (SELECT 1 FROM _admin_tx_guard WHERE id = 1 AND active = 1)
    BEGIN
        SELECT RAISE(ABORT, 'DB_PRIVILEGE_ESCALATION_BLOCKED: organization verification can only be modified inside admin_tx_override');
    END;
    """,
    # Enforce append-only immutability on audit_logs
    "DROP TRIGGER IF EXISTS trg_audit_logs_no_update;",
    """
    CREATE TRIGGER trg_audit_logs_no_update
    BEFORE UPDATE ON audit_logs
    FOR EACH ROW
    BEGIN
        SELECT RAISE(ABORT, 'DB_AUDIT_IMMUTABLE: audit_logs is strictly append-only');
    END;
    """,
    "DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;",
    """
    CREATE TRIGGER trg_audit_logs_no_delete
    BEFORE DELETE ON audit_logs
    FOR EACH ROW
    BEGIN
        SELECT RAISE(ABORT, 'DB_AUDIT_IMMUTABLE: audit_logs rows cannot be deleted');
    END;
    """,
)


POSTGRES_HARDENING_STATEMENTS: tuple[str, ...] = (
    "CREATE EXTENSION IF NOT EXISTS postgis;",
    """
    CREATE INDEX IF NOT EXISTS ix_organizations_geog
    ON organizations USING GIST ((ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography));
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_donations_pickup_geog
    ON donations USING GIST ((ST_SetSRID(ST_MakePoint(pickup_lng, pickup_lat), 4326)::geography));
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_rescue_passes_home_geog
    ON rescue_passes USING GIST ((ST_SetSRID(ST_MakePoint(home_lng, home_lat), 4326)::geography));
    """,
    """
    CREATE OR REPLACE FUNCTION fn_rescuebyte_block_user_escalation()
    RETURNS TRIGGER AS $$
    BEGIN
        IF (
            NEW.login_role IS DISTINCT FROM OLD.login_role
            OR NEW.account_subtype IS DISTINCT FROM OLD.account_subtype
            OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
            OR NEW.role IS DISTINCT FROM OLD.role
        ) AND COALESCE(current_setting('rescuebyte.admin_override', true), '') <> 'on' THEN
            RAISE EXCEPTION 'DB_PRIVILEGE_ESCALATION_BLOCKED: user role or verification requires admin_override';
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    """,
    "DROP TRIGGER IF EXISTS trg_users_no_role_escalation ON users;",
    """
    CREATE TRIGGER trg_users_no_role_escalation
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_block_user_escalation();
    """,
    """
    CREATE OR REPLACE FUNCTION fn_rescuebyte_block_org_escalation()
    RETURNS TRIGGER AS $$
    BEGIN
        IF (
            NEW.verified_status IS DISTINCT FROM OLD.verified_status
            OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
            OR NEW.fssai_verified IS DISTINCT FROM OLD.fssai_verified
            OR NEW.org_type IS DISTINCT FROM OLD.org_type
            OR NEW.account_subtype IS DISTINCT FROM OLD.account_subtype
        ) AND COALESCE(current_setting('rescuebyte.admin_override', true), '') <> 'on' THEN
            RAISE EXCEPTION 'DB_PRIVILEGE_ESCALATION_BLOCKED: organization verification requires admin_override';
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    """,
    "DROP TRIGGER IF EXISTS trg_orgs_no_verify_escalation ON organizations;",
    """
    CREATE TRIGGER trg_orgs_no_verify_escalation
    BEFORE UPDATE ON organizations
    FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_block_org_escalation();
    """,
    """
    CREATE OR REPLACE FUNCTION fn_rescuebyte_audit_append_only()
    RETURNS TRIGGER AS $$
    BEGIN
        RAISE EXCEPTION 'DB_AUDIT_IMMUTABLE: audit_logs is strictly append-only';
    END;
    $$ LANGUAGE plpgsql;
    """,
    "DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;",
    """
    CREATE TRIGGER trg_audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_audit_append_only();
    """,
)


def install_db_hardening_objects(engine: Engine) -> None:
    """Install dialect-specific DB triggers and spatial indexes idempotently."""
    dialect = engine.dialect.name
    with engine.begin() as conn:
        if dialect == "sqlite":
            for stmt in SQLITE_TRIGGERS:
                conn.execute(text(stmt))
        elif dialect == "postgresql":
            for stmt in POSTGRES_HARDENING_STATEMENTS:
                conn.execute(text(stmt))


@contextmanager
def admin_tx_override(db: Session) -> Iterator[None]:
    """Explicitly authorize admin-only role/verification changes within the current transaction."""
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"
    if dialect == "postgresql":
        db.execute(text("SET LOCAL rescuebyte.admin_override = 'on'"))
        yield
        return

    with _sqlite_override_lock:
        db.execute(text("INSERT OR IGNORE INTO _admin_tx_guard (id, active) VALUES (1, 0)"))
        db.execute(text("UPDATE _admin_tx_guard SET active = 1 WHERE id = 1"))
        try:
            yield
            db.flush()
        finally:
            db.execute(text("UPDATE _admin_tx_guard SET active = 0 WHERE id = 1"))
