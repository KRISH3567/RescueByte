"""Tests for upload signature validation, size limits, and EXIF GPS stripping."""

from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image, TiffImagePlugin

from tests.conftest import login_client


def _make_jpeg_with_gps_exif() -> bytes:
    img = Image.new("RGB", (64, 64), color=(20, 83, 45))
    exif = Image.Exif()
    # Tag 0x010F = Make, 0x8825 = GPSInfo IFD
    exif[0x010F] = "TestCameraPhone"
    exif[0x8825] = {
        1: "N",
        2: (
            TiffImagePlugin.IFDRational(12, 1),
            TiffImagePlugin.IFDRational(58, 1),
            TiffImagePlugin.IFDRational(18, 1),
        ),
    }
    buf = BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    return buf.getvalue()


def _create_draft(client: TestClient, csrf: str, clock) -> int:
    now = clock.now()
    payload = {
        "food_name": "Fresh Vegetable Biryani",
        "category": "Prepared Meals",
        "diet_type": "vegetarian",
        "storage_form": "PREPARED",
        "prepared_at": (now).isoformat(),
        "use_by_at": (now.replace(hour=now.hour + 6)).isoformat() if now.hour < 17 else now.isoformat(),
        "storage_method": "cold",
        "temperature_c": 4.5,
        "temperature_unknown": False,
        "weight_kg": 8.0,
        "allergens": "Cashews",
        "packaging_condition": "Sealed foil containers",
        "pickup_address": "42 Residency Road",
        "pickup_area_hint": "Ashok Nagar",
        "pickup_lat": 12.9716,
        "pickup_lng": 77.5946,
        "pickup_window_start": now.isoformat(),
        "pickup_deadline": (now.replace(hour=now.hour + 3)).isoformat() if now.hour < 20 else now.isoformat(),
    }
    res = client.post("/api/v1/donations", json=payload, headers={"X-CSRF-Token": csrf})
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_upload_rejects_bad_signature_and_oversized(client: TestClient, test_env):
    csrf = login_client(client, "donor@saffron.local")
    did = _create_draft(client, csrf, test_env["clock"])

    bad = client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("evil.jpg", b"not-a-real-image-payload", "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert bad.status_code == 422
    assert bad.json()["code"] == "INVALID_IMAGE"

    huge = client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("huge.jpg", b"\xff\xd8\xff" + b"0" * (9 * 1024 * 1024), "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert huge.status_code == 413
    assert huge.json()["code"] == "FILE_TOO_LARGE"


def test_upload_strips_exif_metadata(client: TestClient, test_env):
    csrf = login_client(client, "donor@saffron.local")
    did = _create_draft(client, csrf, test_env["clock"])

    raw_with_exif = _make_jpeg_with_gps_exif()
    with Image.open(BytesIO(raw_with_exif)) as probe:
        assert len(probe.getexif()) > 0

    up = client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("biryani.jpg", raw_with_exif, "image/jpeg")},
        headers={"X-CSRF-Token": csrf},
    )
    assert up.status_code == 200, up.text
    assert up.json()["has_photo"] is True

    dl = client.get(f"/api/v1/donations/{did}/photo")
    assert dl.status_code == 200
    with Image.open(BytesIO(dl.content)) as saved:
        assert len(saved.getexif()) == 0
        assert "exif" not in saved.info
