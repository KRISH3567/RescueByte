"""Dashboard summary metrics and timezone-aware EOD report routes."""

from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, get_app_settings, get_auth_context, require_roles
from app.clock import Clock
from app.config import Settings
from app.db.session import get_db
from app.schemas.reports import DashboardSummaryOut, EODReportOut
from app.services.report_service import build_dashboard_summary, build_eod_report, render_eod_csv

router = APIRouter(tags=["reports"])


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
def dashboard_summary(
    _auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, object]:
    return build_dashboard_summary(db, settings=settings)


@router.get("/reports/eod", response_model=EODReportOut)
def report_eod(
    date: str | None = Query(default=None),
    tz: str | None = Query(default=None),
    _auth: AuthContext = Depends(require_roles("NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    tz_name = tz or settings.display_timezone
    report_date = date or clock.now().astimezone(ZoneInfo(tz_name)).strftime("%Y-%m-%d")
    return build_eod_report(db, report_date=report_date, tz_name=tz_name, settings=settings)


@router.get("/reports/eod.csv")
def report_eod_csv(
    date: str | None = Query(default=None),
    tz: str | None = Query(default=None),
    _auth: AuthContext = Depends(require_roles("NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> Response:
    tz_name = tz or settings.display_timezone
    report_date = date or clock.now().astimezone(ZoneInfo(tz_name)).strftime("%Y-%m-%d")
    report = build_eod_report(db, report_date=report_date, tz_name=tz_name, settings=settings)
    csv_text = render_eod_csv(report)
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="rescuebyte-eod-{report_date}.csv"'},
    )
