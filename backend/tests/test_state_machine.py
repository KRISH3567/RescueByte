"""Exhaustive tests for Donation state machine transitions and invariants."""

from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from app.db.models import AuditEvent, Donation, Event, Organization, User
from app.schemas.common import AppError
from app.services.state_machine import (
    ALL_STATES,
    ALLOWED_TRANSITIONS,
    TERMINAL_STATES,
    transition_donation,
)


def _make_donation(db, status: str, now: datetime) -> Donation:
    org = db.scalar(select(Organization).where(Organization.org_type == "DONOR").limit(1))
    user = db.scalar(select(User).where(User.role == "DONOR").limit(1))
    d = Donation(
        donor_org_id=org.id,
        created_by_user_id=user.id,
        status=status,
        version=1,
        food_name="Test Rice Tray",
        category="Prepared Meals",
        diet_type="vegetarian",
        storage_form="PREPARED",
        prepared_at=now,
        use_by_at=now,
        storage_method="ambient",
        temperature_c=20.0,
        temperature_unknown=False,
        weight_kg=5.0,
        allergens="None",
        packaging_condition="Sealed",
        pickup_address="Secret Street 1",
        pickup_area_hint="Central",
        pickup_lat=12.97,
        pickup_lng=77.59,
        pickup_window_start=now,
        pickup_deadline=now,
        created_at=now,
        updated_at=now,
    )
    db.add(d)
    db.flush()
    return d


@pytest.mark.parametrize("from_state", ALL_STATES)
@pytest.mark.parametrize("to_state", ALL_STATES)
def test_all_state_pairs(test_env, from_state: str, to_state: str):
    now = datetime(2026, 12, 3, 10, 0, tzinfo=UTC)
    db_manager = test_env["db_manager"]
    with db_manager.SessionLocal() as db:
        d = _make_donation(db, from_state, now)
        allowed = to_state in ALLOWED_TRANSITIONS[from_state]
        if allowed:
            evt = transition_donation(
                db,
                donation=d,
                to_status=to_state,
                actor_user_id=None,
                actor_role="SYSTEM",
                action="TEST_TRANSITION",
                reason="Unit test transition",
                now=now,
            )
            db.commit()
            assert d.status == to_state
            assert d.version == 2
            assert evt.payload_json.get("pickup_address") is None
            audit = db.scalar(select(AuditEvent).where(AuditEvent.donation_id == d.id).limit(1))
            assert audit is not None
            assert audit.old_state == from_state
            assert audit.new_state == to_state
        else:
            with pytest.raises(AppError) as exc:
                transition_donation(
                    db,
                    donation=d,
                    to_status=to_state,
                    actor_user_id=None,
                    actor_role="SYSTEM",
                    action="INVALID_TRANSITION",
                    reason="Should fail",
                    now=now,
                )
            assert exc.value.status_code == 409
            assert exc.value.code == "INVALID_STATE_TRANSITION"


def test_terminal_states_never_reopen(test_env):
    for state in TERMINAL_STATES:
        assert ALLOWED_TRANSITIONS[state] == frozenset()
