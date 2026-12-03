"""Tests for owner email routing (ks19782008@gmail.com) across public contact & EOD analysis."""

from fastapi.testclient import TestClient

from tests.conftest import login_client


def test_public_contact_routes_to_owner_email(client: TestClient) -> None:
    res = client.post(
        "/api/v1/public/contact",
        json={
            "sender_name": "Meera Nair",
            "sender_email": "meera@sewakitchen.org",
            "role_type": "NGO Partnership Request",
            "organization_name": "Sewa Community Kitchen",
            "area_hint": "Indiranagar",
            "message": "We can accept 45 kg vegetarian trays daily between 6 PM and 11 PM.",
        },
    )
    assert res.status_code == 200, res.text
    payload = res.json()
    assert payload["ok"] is True
    assert payload["recipient"] == "ks19782008@gmail.com"
    assert payload["delivery_mode"] == "mailto_fallback"
    assert payload["mailto_url"].startswith("mailto:ks19782008@gmail.com?subject=")


def test_email_report_to_owner_compiles_analysis(client: TestClient) -> None:
    csrf = login_client(client, "ngo@asha.local")
    res = client.post(
        "/api/v1/reports/email-owner",
        json={"note": "Evening shift completed smoothly."},
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 200, res.text
    payload = res.json()
    assert payload["ok"] is True
    assert payload["recipient"] == "ks19782008@gmail.com"
    assert payload["mailto_url"].startswith("mailto:ks19782008@gmail.com?subject=")


def test_donor_cannot_email_owner_eod_report(client: TestClient) -> None:
    csrf = login_client(client, "donor@saffron.local")
    res = client.post(
        "/api/v1/reports/email-owner",
        json={},
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 403
