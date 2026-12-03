"""Shared API error envelope and exception types (PRD §11)."""

from typing import Any

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    code: str
    message: str
    field_errors: dict[str, list[str]] = Field(default_factory=dict)
    request_id: str = ""


class AppError(Exception):
    """Domain or API error serialized into the standard ErrorResponse shape."""

    def __init__(
        self,
        *,
        status_code: int,
        code: str,
        message: str,
        field_errors: dict[str, list[str]] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field_errors = field_errors or {}


def ok_envelope(data: Any = None) -> dict[str, Any]:
    return {"ok": True, "data": data}
