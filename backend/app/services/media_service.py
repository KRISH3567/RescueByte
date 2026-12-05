"""Secure image validation, EXIF stripping, re-encoding, and QR PNG generation."""

import base64
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError
import qrcode
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import MediaBlob
from app.schemas.common import AppError

ALLOWED_IMAGE_FORMATS = {"JPEG": ("jpg", "image/jpeg"), "PNG": ("png", "image/png"), "WEBP": ("webp", "image/webp")}


async def read_upload_bounded(upload_file: object, max_bytes: int) -> bytes:
    """Stream multipart file in 64 KB chunks so oversized payloads abort before buffering RAM."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024
    while True:
        chunk = await upload_file.read(chunk_size)  # type: ignore[attr-defined]
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise AppError(
                status_code=413,
                code="FILE_TOO_LARGE",
                message=f"Image exceeds {max_bytes // (1024 * 1024)} MB limit.",
            )
        chunks.append(chunk)
    raw_bytes = b"".join(chunks)
    if not raw_bytes:
        raise AppError(status_code=422, code="EMPTY_UPLOAD", message="Uploaded file is empty.")
    return raw_bytes


def sanitize_and_save_image(
    raw_bytes: bytes,
    *,
    settings: Settings,
    subdir: str = "donations",
    db: Session | None = None,
) -> str:
    """Validate signature, size, re-encode stripping ALL EXIF/metadata, and save under UUID filename."""
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if not raw_bytes:
        raise AppError(status_code=422, code="EMPTY_UPLOAD", message="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise AppError(
            status_code=413,
            code="FILE_TOO_LARGE",
            message=f"Image exceeds {settings.max_upload_mb} MB limit.",
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            fmt = (probe.format or "").upper()
            probe.verify()
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise AppError(
            status_code=422,
            code="INVALID_IMAGE",
            message="File is not a valid JPEG, PNG, or WebP image.",
        ) from exc

    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise AppError(
            status_code=422,
            code="UNSUPPORTED_IMAGE_FORMAT",
            message="Only JPEG, PNG, and WebP images are supported.",
        )

    ext, content_type = ALLOWED_IMAGE_FORMATS[fmt]
    with Image.open(BytesIO(raw_bytes)) as img:
        transposed = ImageOps.exif_transpose(img)
        if fmt == "JPEG" and transposed.mode not in ("RGB", "L"):
            clean = transposed.convert("RGB")
        elif fmt in ("PNG", "WEBP") and transposed.mode not in ("RGB", "RGBA", "L"):
            clean = transposed.convert("RGBA")
        else:
            clean = transposed.copy()

        # Copy raw pixel bytes into a fresh Image instance so no EXIF/GPS/ICC metadata carries over
        stripped = Image.frombytes(clean.mode, clean.size, clean.tobytes())
        stripped.thumbnail((settings.max_image_dimension_px, settings.max_image_dimension_px), Image.Resampling.LANCZOS)

        buf = BytesIO()
        save_kwargs = {"quality": 85} if fmt in ("JPEG", "WEBP") else {"optimize": True}
        stripped.save(buf, format=fmt, **save_kwargs)
        encoded_bytes = buf.getvalue()

        out_dir: Path = settings.upload_path / subdir
        out_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid.uuid4().hex}.{ext}"
        dest = out_dir / filename
        dest.write_bytes(encoded_bytes)

    rel_path = f"{subdir}/{filename}"
    if db is not None:
        db.add(
            MediaBlob(
                path_key=rel_path,
                content_type=content_type,
                data_bytes=encoded_bytes,
                created_at=datetime.now(UTC),
            )
        )
        db.flush()
    return rel_path


def resolve_upload_file(relative_path: str, settings: Settings, db: Session | None = None) -> Path:
    base = settings.upload_path.resolve()
    target = (base / relative_path).resolve()
    if not target.is_relative_to(base):
        raise AppError(status_code=404, code="PHOTO_NOT_FOUND", message="Photo not found.")
    if target.is_file():
        return target
    if db is not None:
        blob = db.scalar(select(MediaBlob).where(MediaBlob.path_key == relative_path))
        if blob is not None:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(blob.data_bytes)
            return target
    raise AppError(status_code=404, code="PHOTO_NOT_FOUND", message="Photo not found.")


def generate_qr_data_url(payload_text: str) -> str:
    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(payload_text)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#1C2420", back_color="#FFFFFF")
    buf = BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"
