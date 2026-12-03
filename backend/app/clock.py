"""Injectable server clock supporting deterministic tests and demo-mode time shifts."""

from datetime import UTC, datetime, timedelta
from threading import Lock


class Clock:
    """UTC clock with optional demo offset (disabled outside demo mode)."""

    def __init__(self, initial_offset_minutes: int = 0) -> None:
        self._lock = Lock()
        self._offset = timedelta(minutes=initial_offset_minutes)

    def now(self) -> datetime:
        with self._lock:
            return datetime.now(UTC) + self._offset

    def set_offset_minutes(self, minutes: int) -> None:
        with self._lock:
            self._offset = timedelta(minutes=minutes)

    def advance_minutes(self, minutes: int) -> datetime:
        with self._lock:
            self._offset += timedelta(minutes=minutes)
            return datetime.now(UTC) + self._offset

    def offset_minutes(self) -> int:
        with self._lock:
            return int(self._offset.total_seconds() // 60)

    def reset(self) -> None:
        with self._lock:
            self._offset = timedelta(0)


class FixedClock(Clock):
    """Deterministic fixed clock for unit and integration tests."""

    def __init__(self, fixed_time: datetime) -> None:
        super().__init__(0)
        self._fixed = fixed_time.astimezone(UTC) if fixed_time.tzinfo else fixed_time.replace(tzinfo=UTC)

    def now(self) -> datetime:
        with self._lock:
            return self._fixed + self._offset

    def set_time(self, fixed_time: datetime) -> None:
        with self._lock:
            self._fixed = fixed_time.astimezone(UTC) if fixed_time.tzinfo else fixed_time.replace(tzinfo=UTC)
            self._offset = timedelta(0)


_app_clock = Clock()


def get_clock() -> Clock:
    return _app_clock
