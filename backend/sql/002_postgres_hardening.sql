-- RescueByte v2.0 PostgreSQL + PostGIS Hardening Reference Script
-- Paired with Alembic revision b7e2c1a94d10 (native FastAPI + PostgreSQL/PostGIS stack).
-- Safe to run multiple times (idempotent).

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. PostGIS Geography Spatial Indexes (1 km RescuePass & 5 km NGO Radius Routing)
CREATE INDEX IF NOT EXISTS ix_organizations_geog
ON organizations USING GIST ((ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography));

CREATE INDEX IF NOT EXISTS ix_donations_pickup_geog
ON donations USING GIST ((ST_SetSRID(ST_MakePoint(pickup_lng, pickup_lat), 4326)::geography));

CREATE INDEX IF NOT EXISTS ix_rescue_passes_home_geog
ON rescue_passes USING GIST ((ST_SetSRID(ST_MakePoint(home_lng, home_lat), 4326)::geography));

-- 2. BEFORE UPDATE Anti-Escalation Triggers (Users & Organizations)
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

DROP TRIGGER IF EXISTS trg_users_no_role_escalation ON users;
CREATE TRIGGER trg_users_no_role_escalation
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_block_user_escalation();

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

DROP TRIGGER IF EXISTS trg_orgs_no_verify_escalation ON organizations;
CREATE TRIGGER trg_orgs_no_verify_escalation
BEFORE UPDATE ON organizations
FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_block_org_escalation();

-- 3. Strict Append-Only Immutability Trigger on audit_logs
CREATE OR REPLACE FUNCTION fn_rescuebyte_audit_append_only()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'DB_AUDIT_IMMUTABLE: audit_logs is strictly append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;
CREATE TRIGGER trg_audit_logs_append_only
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION fn_rescuebyte_audit_append_only();

-- 4. Atomic PostgreSQL Inventory Claim Function (SELECT ... FOR UPDATE + 3 kg / 2 slots/day anti-reseller cap)
CREATE OR REPLACE FUNCTION fn_claim_donation_atomic(
    p_donation_id INTEGER,
    p_receiver_user_id INTEGER,
    p_ngo_org_id INTEGER,
    p_claim_intent VARCHAR,
    p_requested_kg DOUBLE PRECISION,
    p_eta_minutes INTEGER,
    p_day_ist VARCHAR,
    p_now TIMESTAMPTZ
) RETURNS INTEGER AS $$
DECLARE
    v_donation RECORD;
    v_user RECORD;
    v_claim_id INTEGER;
    v_daily_kg DOUBLE PRECISION;
    v_daily_slots INTEGER;
    v_unit_price NUMERIC(12, 2);
    v_total_amt NUMERIC(12, 2);
BEGIN
    SELECT id, login_role, account_subtype, is_verified, is_active
      INTO v_user
      FROM users
     WHERE id = p_receiver_user_id
       FOR UPDATE;

    IF NOT FOUND OR NOT v_user.is_active OR v_user.login_role <> 'receiver' THEN
        RAISE EXCEPTION 'FORBIDDEN_RECEIVER';
    END IF;

    IF p_requested_kg <= 0 THEN
        RAISE EXCEPTION 'INVALID_QUANTITY';
    END IF;

    -- Lock donation row before checking remaining_kg
    SELECT id, weight_kg, remaining_kg, asking_price, status, routing_mode, pickup_deadline
      INTO v_donation
      FROM donations
     WHERE id = p_donation_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DONATION_NOT_FOUND';
    END IF;
    IF v_donation.status NOT IN ('AVAILABLE', 'CLAIMED') THEN
        RAISE EXCEPTION 'CLAIM_CONFLICT';
    END IF;
    IF v_donation.pickup_deadline <= p_now THEN
        RAISE EXCEPTION 'DONATION_EXPIRED';
    END IF;
    IF v_donation.remaining_kg < p_requested_kg THEN
        RAISE EXCEPTION 'INSUFFICIENT_REMAINING_KG';
    END IF;

    -- Anti-reseller personal buyer quota (max 3 kg AND max 2 slots per IST day)
    IF v_user.account_subtype = 'individual_buyer' THEN
        SELECT COALESCE(SUM(claimed_qty_kg), 0), COALESCE(SUM(slot_count), 0)
          INTO v_daily_kg, v_daily_slots
          FROM claims
         WHERE receiver_user_id = p_receiver_user_id
           AND claim_day_ist = p_day_ist
           AND status <> 'CANCELLED'
           AND claim_intent = 'personal';

        IF (v_daily_kg + p_requested_kg) > 3.0 OR (v_daily_slots + 1) > 2 THEN
            RAISE EXCEPTION 'BUYER_DAILY_QUOTA_EXCEEDED';
        END IF;
    END IF;

    v_unit_price := v_donation.asking_price;
    v_total_amt := ROUND(v_unit_price * p_requested_kg::NUMERIC, 2);

    UPDATE donations
       SET remaining_kg = remaining_kg - p_requested_kg,
           status = CASE WHEN (remaining_kg - p_requested_kg) <= 0 THEN 'CLAIMED' ELSE status END,
           version = version + 1,
           facts_locked_at = COALESCE(facts_locked_at, p_now),
           claimed_at = COALESCE(claimed_at, p_now),
           updated_at = p_now
     WHERE id = p_donation_id;

    INSERT INTO claims (
        donation_id, ngo_org_id, claimed_by_user_id, receiver_user_id,
        claim_intent, claimed_qty_kg, slot_count, claim_day_ist,
        is_paid, unit_price_inr, total_amount_inr, payment_status,
        eta_minutes, status, claimed_at, claim_deadline
    ) VALUES (
        p_donation_id, p_ngo_org_id, p_receiver_user_id, p_receiver_user_id,
        p_claim_intent, p_requested_kg, 1, p_day_ist,
        (v_total_amt > 0), v_unit_price, v_total_amt,
        CASE WHEN v_total_amt > 0 THEN 'PENDING' ELSE 'NONE' END,
        p_eta_minutes, 'ACTIVE', p_now, v_donation.pickup_deadline
    )
    RETURNING id INTO v_claim_id;

    RETURN v_claim_id;
END;
$$ LANGUAGE plpgsql;

-- 5. Atomic PostgreSQL RescuePass Redemption (Nonce Replay + 150m GPS Lock + <= 2/day Quota)
CREATE OR REPLACE FUNCTION fn_redeem_rescue_pass_atomic(
    p_pass_id INTEGER,
    p_donation_id INTEGER,
    p_shop_org_id INTEGER,
    p_scanner_user_id INTEGER,
    p_nonce VARCHAR,
    p_nonce_expires_at TIMESTAMPTZ,
    p_scanner_lat DOUBLE PRECISION,
    p_scanner_lng DOUBLE PRECISION,
    p_qty_kg DOUBLE PRECISION,
    p_day_ist VARCHAR,
    p_now TIMESTAMPTZ
) RETURNS INTEGER AS $$
DECLARE
    v_pass RECORD;
    v_shop RECORD;
    v_donation RECORD;
    v_distance_m DOUBLE PRECISION;
    v_today_count INTEGER;
    v_nonce_id INTEGER;
    v_redemption_id INTEGER;
BEGIN
    SELECT id, daily_limit, active_status, funded_balance_inr
      INTO v_pass
      FROM rescue_passes
     WHERE id = p_pass_id
       FOR UPDATE;

    IF NOT FOUND OR v_pass.active_status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'PASS_INACTIVE';
    END IF;

    SELECT id, latitude, longitude, payouts_paused
      INTO v_shop
      FROM organizations
     WHERE id = p_shop_org_id;

    v_distance_m := ST_Distance(
        ST_SetSRID(ST_MakePoint(p_scanner_lng, p_scanner_lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(v_shop.longitude, v_shop.latitude), 4326)::geography
    );
    IF v_distance_m > 150.0 THEN
        RAISE EXCEPTION 'GPS_LOCK_FAILED';
    END IF;

    SELECT COUNT(*)
      INTO v_today_count
      FROM pass_redemptions
     WHERE rescue_pass_id = p_pass_id
       AND redemption_day_ist = p_day_ist;

    IF v_today_count >= v_pass.daily_limit THEN
        RAISE EXCEPTION 'RESCUEPASS_DAILY_QUOTA_EXCEEDED';
    END IF;

    INSERT INTO used_nonces (nonce, purpose, rescue_pass_id, expires_at, consumed_at)
    VALUES (p_nonce, 'rescue_pass', p_pass_id, p_nonce_expires_at, p_now)
    RETURNING id INTO v_nonce_id;

    SELECT id, remaining_kg, asking_price
      INTO v_donation
      FROM donations
     WHERE id = p_donation_id
       FOR UPDATE;

    IF NOT FOUND OR v_donation.remaining_kg < p_qty_kg THEN
        RAISE EXCEPTION 'INSUFFICIENT_REMAINING_KG';
    END IF;

    UPDATE donations
       SET remaining_kg = remaining_kg - p_qty_kg,
           version = version + 1,
           updated_at = p_now
     WHERE id = p_donation_id;

    INSERT INTO pass_redemptions (
        rescue_pass_id, donation_id, shop_org_id, scanner_user_id, nonce_id,
        qty_kg, amount_inr, scanner_lat, scanner_lng, distance_meters, redemption_day_ist, created_at
    ) VALUES (
        p_pass_id, p_donation_id, p_shop_org_id, p_scanner_user_id, v_nonce_id,
        p_qty_kg, v_donation.asking_price, p_scanner_lat, p_scanner_lng, v_distance_m, p_day_ist, p_now
    )
    RETURNING id INTO v_redemption_id;

    RETURN v_redemption_id;
END;
$$ LANGUAGE plpgsql;

-- 6. Row-Level Security (defense-in-depth when PostgreSQL app session variables are enforced)
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE rescue_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pass_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fssai_schedule2_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sponsorship_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_audit_logs_insert_only ON audit_logs;
CREATE POLICY p_audit_logs_insert_only ON audit_logs FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS p_audit_logs_admin_read ON audit_logs;
CREATE POLICY p_audit_logs_admin_read ON audit_logs FOR SELECT
USING (COALESCE(current_setting('rescuebyte.current_role', true), '') = 'admin');

COMMIT;
