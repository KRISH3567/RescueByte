"""Nearby NGO radius matching route (strict verified org + masked coords for donors)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, get_app_settings, require_roles, require_verified_org
from app.clock import Clock
from app.config import Settings
from app.db.session import get_db
from app.services.geo_service import find_matching_ngos

router = APIRouter(prefix="/ngos", tags=["ngos"])


@router.get("/nearby")
def get_nearby_ngos(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
    radius_km: float | None = Query(default=None, gt=0, le=100),
    diet_type: str | None = Query(default=None),
    weight_kg: float | None = Query(default=None, gt=0),
    auth: AuthContext = Depends(require_roles("DONOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> list[dict[str, object]]:
    require_verified_org(auth)
    is_admin = auth.user.role == "ADMIN" or (auth.user.role == "DEMO_OPERATOR" and settings.demo_mode)
    r_km = radius_km if radius_km is not None else settings.search_radius_km
    matches = find_matching_ngos(
        db,
        lat=lat,
        lng=lng,
        radius_km=r_km,
        diet_type=diet_type,
        weight_kg=weight_kg,
        now_utc=clock.now(),
        tz_name=settings.display_timezone,
        verified_only=True,
    )
    return [
        {
            "id": ngo.id,
            "name": ngo.name,
            "area_hint": ngo.area_hint,
            "latitude": ngo.latitude if is_admin else round(ngo.latitude, 2),
            "longitude": ngo.longitude if is_admin else round(ngo.longitude, 2),
            "straight_line_distance_km": dist,
            "accepted_diet_types": ngo.accepted_diet_types,
            "capacity_kg": ngo.capacity_kg,
            "verified_status": ngo.verified_status,
        }
        for ngo, dist in matches
    ]
