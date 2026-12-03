"""Tests for FR-02 validation, FR-04 deterministic rules, Dual Cloud Vision AI, and admin review."""

from datetime import timedelta
from io import BytesIO
import json
import time

from fastapi.testclient import TestClient
from PIL import Image

from app.api.donations import get_ai_coordinator
from app.config import Settings
from app.services.ai_provider import (
    AIProviderCoordinator,
    BedrockVisionProvider,
    FallbackProvider,
    GeminiVisionProvider,
)
from tests.conftest import login_client


def _clean_png_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(22, 101, 52))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _base_payload(now, **overrides):
    data = {
        "food_name": "Paneer Wrap Trays",
        "category": "Prepared Meals",
        "diet_type": "vegetarian",
        "storage_form": "PREPARED",
        "prepared_at": (now - timedelta(minutes=30)).isoformat(),
        "use_by_at": (now + timedelta(hours=5)).isoformat(),
        "storage_method": "cold",
        "temperature_c": 4.0,
        "temperature_unknown": False,
        "weight_kg": 10.0,
        "allergens": "Dairy, wheat",
        "packaging_condition": "Sealed food-grade boxes",
        "pickup_address": "42 Residency Road",
        "pickup_area_hint": "Ashok Nagar",
        "pickup_lat": 12.9716,
        "pickup_lng": 77.5946,
        "pickup_window_start": now.isoformat(),
        "pickup_deadline": (now + timedelta(hours=2)).isoformat(),
    }
    data.update(overrides)
    return data


def _create_and_upload(client: TestClient, csrf: str, payload: dict, with_photo: bool = True) -> int:
    r = client.post("/api/v1/donations", json=payload, headers={"X-CSRF-Token": csrf})
    assert r.status_code == 201, r.text
    did = r.json()["id"]
    if with_photo:
        up = client.post(
            f"/api/v1/donations/{did}/photo",
            files={"file": ("meal.png", _clean_png_bytes(), "image/png")},
            headers={"X-CSRF-Token": csrf},
        )
        assert up.status_code == 200, up.text
    return did


def test_validation_blocks_bad_timestamps_and_packaged_missing(client: TestClient, test_env):
    csrf = login_client(client, "donor@saffron.local")
    now = test_env["clock"].now()
    did = _create_and_upload(
        client,
        csrf,
        _base_payload(
            now,
            storage_form="PACKAGED",
            pickup_deadline=(now + timedelta(hours=8)).isoformat(),  # after use_by_at
        ),
        with_photo=False,
    )
    sub = client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": csrf})
    assert sub.status_code == 422
    fe = sub.json()["field_errors"]
    assert "pickup_deadline" in fe
    assert "batch_number" in fe
    assert "photo" in fe


def test_deterministic_rules_cover_every_case(client: TestClient, test_env):
    csrf = login_client(client, "donor@saffron.local")
    now = test_env["clock"].now()

    # 1. Valid -> AUTO_PASS -> AVAILABLE
    d_ok = _create_and_upload(client, csrf, _base_payload(now))
    r_ok = client.post(f"/api/v1/donations/{d_ok}/submit", headers={"X-CSRF-Token": csrf})
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "AVAILABLE"
    assert r_ok.json()["latest_review"]["rule_ids"] == ["R-ALL-PASS"]

    # 2. Expired use_by_at -> REJECTED
    d_exp = _create_and_upload(
        client,
        csrf,
        _base_payload(
            now,
            prepared_at=(now - timedelta(hours=5)).isoformat(),
            use_by_at=(now - timedelta(minutes=10)).isoformat(),
            pickup_window_start=(now - timedelta(hours=4)).isoformat(),
            pickup_deadline=(now - timedelta(minutes=20)).isoformat(),
        ),
    )
    r_exp = client.post(f"/api/v1/donations/{d_exp}/submit", headers={"X-CSRF-Token": csrf})
    assert r_exp.json()["status"] == "REJECTED"
    assert "R-EXPIRED-HARD" in r_exp.json()["latest_review"]["rule_ids"]

    # 3. Unknown temp -> PENDING_REVIEW
    d_unk = _create_and_upload(client, csrf, _base_payload(now, temperature_unknown=True, temperature_c=None))
    r_unk = client.post(f"/api/v1/donations/{d_unk}/submit", headers={"X-CSRF-Token": csrf})
    assert r_unk.json()["status"] == "PENDING_REVIEW"
    assert "R-TEMP-UNKNOWN" in r_unk.json()["latest_review"]["rule_ids"]

    # 4. Cold > 7C -> PENDING_REVIEW
    d_warm = _create_and_upload(client, csrf, _base_payload(now, temperature_c=11.5))
    r_warm = client.post(f"/api/v1/donations/{d_warm}/submit", headers={"X-CSRF-Token": csrf})
    assert r_warm.json()["status"] == "PENDING_REVIEW"
    assert "R-COLD-HOLD-EXCEEDED" in r_warm.json()["latest_review"]["rule_ids"]

    # 5. Hot-held with unset HOT_HOLD_MIN_C -> PENDING_REVIEW
    d_hot = _create_and_upload(client, csrf, _base_payload(now, storage_method="hot", temperature_c=65.0))
    r_hot = client.post(f"/api/v1/donations/{d_hot}/submit", headers={"X-CSRF-Token": csrf})
    assert r_hot.json()["status"] == "PENDING_REVIEW"
    assert "R-HOT-HOLD-UNCONFIGURED" in r_hot.json()["latest_review"]["rule_ids"]

    # 6. No photo with written reason -> PENDING_REVIEW
    d_nophoto = _create_and_upload(
        client,
        csrf,
        _base_payload(now, no_photo_reason="Camera lens fogged in cold room"),
        with_photo=False,
    )
    r_nophoto = client.post(f"/api/v1/donations/{d_nophoto}/submit", headers={"X-CSRF-Token": csrf})
    assert r_nophoto.json()["status"] == "PENDING_REVIEW"
    assert "R-NO-PHOTO" in r_nophoto.json()["latest_review"]["rule_ids"]

    # 7. Lead time < MIN_PICKUP_LEAD_MIN (30m) -> PENDING_REVIEW
    d_lead = _create_and_upload(
        client,
        csrf,
        _base_payload(now, pickup_deadline=(now + timedelta(minutes=20)).isoformat()),
    )
    r_lead = client.post(f"/api/v1/donations/{d_lead}/submit", headers={"X-CSRF-Token": csrf})
    assert r_lead.json()["status"] == "PENDING_REVIEW"
    assert "R-LEAD-TIME-LOW" in r_lead.json()["latest_review"]["rule_ids"]


def test_admin_only_review_and_donor_edit_reverts_to_review(client: TestClient, test_env):
    donor_csrf = login_client(client, "donor@saffron.local")
    now = test_env["clock"].now()
    did = _create_and_upload(client, donor_csrf, _base_payload(now, temperature_unknown=True, temperature_c=None))
    client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": donor_csrf})

    # Donor cannot approve their own listing
    forbidden = client.post(
        f"/api/v1/donations/{did}/review",
        json={"decision": "APPROVE", "reason": "Self approve"},
        headers={"X-CSRF-Token": donor_csrf},
    )
    assert forbidden.status_code == 403

    admin_csrf = login_client(client, "admin@rescuebyte.local")
    approved = client.post(
        f"/api/v1/donations/{did}/review",
        json={"decision": "APPROVE", "reason": "Verified temp log via kitchen call."},
        headers={"X-CSRF-Token": admin_csrf},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "AVAILABLE"

    # Donor edits facts after approval -> returns to PENDING_REVIEW
    donor_csrf = login_client(client, "donor@saffron.local")
    edited = client.patch(
        f"/api/v1/donations/{did}",
        json={"weight_kg": 12.0},
        headers={"X-CSRF-Token": donor_csrf},
    )
    assert edited.status_code == 200
    assert edited.json()["status"] == "PENDING_REVIEW"


def test_bedrock_gemini_failover_and_timeout_safety(client: TestClient, test_env):
    now = test_env["clock"].now()
    cfg = Settings(
        demo_mode=True,
        ai_provider="auto",
        ai_timeout_seconds=0.2,
        aws_bearer_token_bedrock="test-token",
        gemini_api_key="test-gemini-key",
    )

    class FakeBedrockClient:
        def __init__(self, mode: str):
            self.mode = mode

        def converse(self, **_kwargs):
            if self.mode == "slow":
                time.sleep(0.5)
            if self.mode == "error":
                raise RuntimeError("Bedrock throttled")
            return {
                "output": {
                    "message": {
                        "content": [
                            {
                                "text": json.dumps(
                                    {
                                        "food_labels": ["paneer wrap", "foil container"],
                                        "short_description": "Sealed foil trays visible.",
                                        "visible_concern_flags": [],
                                        "requires_human_review": False,
                                        "confidence": 0.91,
                                        "safe_to_eat": True,  # must be stripped!
                                    }
                                )
                            }
                        ]
                    }
                }
            }

    class FakeGeminiClient:
        def __init__(self, fail: bool = False, flag_concern: bool = False):
            self.fail = fail
            self.flag_concern = flag_concern
            self.models = self

        def generate_content(self, **_kwargs):
            if self.fail:
                raise RuntimeError("Gemini quota exhausted")

            from types import SimpleNamespace

            return SimpleNamespace(
                text=json.dumps(
                    {
                        "food_labels": ["bakery box"],
                        "short_description": "Box corner appears crushed.",
                        "visible_concern_flags": ["damaged packaging"] if self.flag_concern else [],
                        "requires_human_review": self.flag_concern,
                        "confidence": 0.88,
                    }
                )
            )

    # Case 1: Bedrock succeeds -> READY_BEDROCK, safe_to_eat absent
    b1 = BedrockVisionProvider(cfg)
    b1._create_client = lambda: FakeBedrockClient("ok")  # type: ignore[method-assign]
    g1 = GeminiVisionProvider(cfg)
    g1._create_client = lambda: FakeGeminiClient()  # type: ignore[method-assign]
    coord1 = AIProviderCoordinator(cfg, bedrock=b1, gemini=g1, fallback=FallbackProvider(cfg))
    test_env["app"].dependency_overrides[get_ai_coordinator] = lambda: coord1

    csrf = login_client(client, "donor@saffron.local")
    d1 = _create_and_upload(client, csrf, _base_payload(now))
    r1 = client.post(f"/api/v1/donations/{d1}/submit", headers={"X-CSRF-Token": csrf})
    assert r1.status_code == 200
    ai1 = r1.json()["latest_ai_analysis"]
    assert ai1["status"] == "READY_BEDROCK"
    assert "safe_to_eat" not in ai1
    assert r1.json()["status"] == "AVAILABLE"

    # Case 2: Bedrock times out -> Gemini failover flags concern -> HOLD_REVIEW
    b2 = BedrockVisionProvider(cfg)
    b2._create_client = lambda: FakeBedrockClient("slow")  # type: ignore[method-assign]
    g2 = GeminiVisionProvider(cfg)
    g2._create_client = lambda: FakeGeminiClient(flag_concern=True)  # type: ignore[method-assign]
    coord2 = AIProviderCoordinator(cfg, bedrock=b2, gemini=g2, fallback=FallbackProvider(cfg))
    test_env["app"].dependency_overrides[get_ai_coordinator] = lambda: coord2

    d2 = _create_and_upload(client, csrf, _base_payload(now))
    r2 = client.post(f"/api/v1/donations/{d2}/submit", headers={"X-CSRF-Token": csrf})
    assert r2.status_code == 200
    ai2 = r2.json()["latest_ai_analysis"]
    assert ai2["status"] == "READY_GEMINI"
    assert ai2["visible_concern_flags"] == ["damaged packaging"]
    assert r2.json()["status"] == "PENDING_REVIEW"
    assert "R-AI-CONCERN" in r2.json()["latest_review"]["rule_ids"]

    # Case 3: Both Bedrock and Gemini fail -> FALLBACK, rules still decide (AVAILABLE)
    b3 = BedrockVisionProvider(cfg)
    b3._create_client = lambda: FakeBedrockClient("error")  # type: ignore[method-assign]
    g3 = GeminiVisionProvider(cfg)
    g3._create_client = lambda: FakeGeminiClient(fail=True)  # type: ignore[method-assign]
    coord3 = AIProviderCoordinator(cfg, bedrock=b3, gemini=g3, fallback=FallbackProvider(cfg))
    test_env["app"].dependency_overrides[get_ai_coordinator] = lambda: coord3

    d3 = _create_and_upload(client, csrf, _base_payload(now))
    r3 = client.post(f"/api/v1/donations/{d3}/submit", headers={"X-CSRF-Token": csrf})
    assert r3.status_code == 200
    ai3 = r3.json()["latest_ai_analysis"]
    assert ai3["status"] == "FALLBACK"
    assert ai3["short_description"] == "No visual analysis performed"
    assert r3.json()["status"] == "AVAILABLE"
