"""Haversine straight-line distance, NGO matching filters, and location ping retention."""

from datetime import datetime, timedelta
import math
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import Donation, LocationPing, Organization

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate straight-line great-circle distance in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(EARTH_RADIUS_KM * c, 2)


def is_within_operating_hours(hours_json: dict[str, str], now_utc: datetime, tz_name: str) -> bool:
    if not hours_json or "open" not in hours_json or "close" not in hours_json:
        return True
    local_dt = now_utc.astimezone(ZoneInfo(tz_name))
    hhmm = local_dt.strftime("%H:%M")
    open_t = hours_json["open"]
    close_t = hours_json["close"]
    if open_t <= close_t:
        return open_t <= hhmm <= close_t
    return hhmm >= open_t or hhmm <= close_t


def find_matching_ngos(
    db: Session,
    *,
    lat: float,
    lng: float,
    radius_km: float,
    diet_type: str | None = None,
    weight_kg: float | None = None,
    now_utc: datetime | None = None,
    tz_name: str = "Asia/Kolkata",
    verified_only: bool = True,
) -> list[tuple[Organization, float]]:
    stmt = select(Organization).where(Organization.org_type == "NGO")
    if verified_only:
        stmt = stmt.where(Organization.verified_status == "VERIFIED")
    ngos = None
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        try:
            ver_clause = "AND verified_status = 'VERIFIED'" if verified_only else ""
            pg_ids = db.scalars(
                text(
                    f"""
                    SELECT id FROM organizations
                    WHERE org_type = 'NGO' {ver_clause}
                      AND ST_DWithin(
                        ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography,
                        ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                        :radius_m
                      )
                    """
                ),
                {"lat": lat, "lng": lng, "radius_m": radius_km * 1000.0},
            ).all()
            if pg_ids:
                ngos = db.scalars(select(Organization).where(Organization.id.in_(pg_ids))).all()
            else:
                ngos = []
        except Exception:
            ngos = None
    if ngos is None:
        ngos = db.scalars(stmt).all()
    matched: list[tuple[Organization, float]] = []
    for ngo in ngos:
        dist = haversine_km(lat, lng, ngo.latitude, ngo.longitude)
        if dist > radius_km:
            continue
        if diet_type and ngo.accepted_diet_types and diet_type not in ngo.accepted_diet_types:
            continue
        if weight_kg is not None and ngo.capacity_kg < weight_kg:
            continue
        if now_utc is not None and not is_within_operating_hours(ngo.operating_hours_json, now_utc, tz_name):
            continue
        matched.append((ngo, dist))
    matched.sort(key=lambda item: item[1])
    return matched


def ngo_matches_donation(
    ngo: Organization,
    donation: Donation,
    *,
    settings: Settings,
    now_utc: datetime,
) -> tuple[bool, float]:
    dist = haversine_km(ngo.latitude, ngo.longitude, donation.pickup_lat, donation.pickup_lng)
    if ngo.verified_status != "VERIFIED":
        return False, dist
    if dist > settings.search_radius_km:
        return False, dist
    if ngo.accepted_diet_types and donation.diet_type not in ngo.accepted_diet_types:
        return False, dist
    if ngo.capacity_kg < donation.weight_kg:
        return False, dist
    if not is_within_operating_hours(ngo.operating_hours_json, now_utc, settings.display_timezone):
        return False, dist
    return True, dist


def purge_expired_location_pings(db: Session, *, now_utc: datetime) -> int:
    result = db.execute(delete(LocationPing).where(LocationPing.expires_at <= now_utc))
    return int(result.rowcount or 0)
