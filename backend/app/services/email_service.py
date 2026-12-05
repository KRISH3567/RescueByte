"""Owner email notification service with optional SMTP delivery and mailto fallback."""

from __future__ import annotations

import asyncio
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from urllib.parse import quote

import httpx

from ..config import Settings, get_settings


@dataclass(frozen=True)
class OwnerEmailResult:
    """Outcome metadata returned whenever an owner notification is dispatched."""

    recipient: str
    subject: str
    delivery_mode: str  # "smtp" | "mailto_fallback"
    delivered_via_smtp: bool
    mailto_url: str
    note: str


def build_mailto_url(recipient: str, subject: str, body: str) -> str:
    """Build a properly encoded mailto URI targeting the configured owner inbox."""
    return f"mailto:{recipient}?subject={quote(subject)}&body={quote(body)}"


def _send_smtp_sync(
    *,
    settings: Settings,
    recipient: str,
    subject: str,
    body: str,
    reply_to: str | None = None,
) -> None:
    msg = EmailMessage()
    sender = settings.smtp_from.strip() or settings.smtp_user.strip() or recipient
    msg["From"] = sender
    msg["To"] = recipient
    msg["Subject"] = subject
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(body)

    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            if settings.smtp_user and settings.smtp_pass:
                server.login(settings.smtp_user, settings.smtp_pass)
            server.send_message(msg)
        return

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
        if settings.smtp_use_tls:
            server.starttls()
        if settings.smtp_user and settings.smtp_pass:
            server.login(settings.smtp_user, settings.smtp_pass)
        server.send_message(msg)


async def dispatch_owner_email(
    *,
    subject: str,
    body: str,
    reply_to: str | None = None,
    settings: Settings | None = None,
) -> OwnerEmailResult:
    """Send an email to settings.owner_email via SMTP if configured, else provide mailto fallback."""
    cfg = settings or get_settings()
    recipient = (cfg.owner_email or "ks19782008@gmail.com").strip()
    mailto_url = build_mailto_url(recipient=recipient, subject=subject, body=body)

    if not cfg.smtp_host.strip():
        if cfg.resend_api_key.strip():
            try:
                sender = (cfg.smtp_from or "RescueByte <onboarding@resend.dev>").strip()
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.post(
                        "https://api.resend.com/emails",
                        headers={"Authorization": f"Bearer {cfg.resend_api_key.strip()}"},
                        json={
                            "from": sender,
                            "to": [recipient],
                            "subject": subject,
                            "text": body,
                            **({"reply_to": reply_to} if reply_to else {}),
                        },
                    )
                    if resp.status_code < 400:
                        return OwnerEmailResult(
                            recipient=recipient,
                            subject=subject,
                            delivery_mode="resend_api",
                            delivered_via_smtp=True,
                            mailto_url=mailto_url,
                            note=f"Email dispatched via Resend API to {recipient}.",
                        )
            except Exception:
                pass
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="mailto_fallback",
            delivered_via_smtp=False,
            mailto_url=mailto_url,
            note=f"Logged for {recipient}; configure SMTP_HOST to dispatch server-side mail automatically.",
        )

    try:
        await asyncio.to_thread(
            _send_smtp_sync,
            settings=cfg,
            recipient=recipient,
            subject=subject,
            body=body,
            reply_to=reply_to,
        )
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="smtp",
            delivered_via_smtp=True,
            mailto_url=mailto_url,
            note=f"Email dispatched directly to {recipient}.",
        )
    except Exception as exc:  # pragma: no cover - defensive runtime guard
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="mailto_fallback",
            delivered_via_smtp=False,
            mailto_url=mailto_url,
            note=f"SMTP unavailable ({exc.__class__.__name__}); recorded for {recipient} with direct mailto link.",
        )


def dispatch_owner_email_sync(
    *,
    subject: str,
    body: str,
    reply_to: str | None = None,
    settings: Settings | None = None,
) -> OwnerEmailResult:
    """Synchronous wrapper for FastAPI BackgroundTasks and sync handlers."""
    cfg = settings or get_settings()
    recipient = (cfg.owner_email or "ks19782008@gmail.com").strip()
    mailto_url = build_mailto_url(recipient=recipient, subject=subject, body=body)

    if not cfg.smtp_host.strip():
        if cfg.resend_api_key.strip():
            try:
                sender = (cfg.smtp_from or "RescueByte <onboarding@resend.dev>").strip()
                resp = httpx.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {cfg.resend_api_key.strip()}"},
                    json={
                        "from": sender,
                        "to": [recipient],
                        "subject": subject,
                        "text": body,
                        **({"reply_to": reply_to} if reply_to else {}),
                    },
                    timeout=8.0,
                )
                if resp.status_code < 400:
                    return OwnerEmailResult(
                        recipient=recipient,
                        subject=subject,
                        delivery_mode="resend_api",
                        delivered_via_smtp=True,
                        mailto_url=mailto_url,
                        note=f"Email dispatched via Resend API to {recipient}.",
                    )
            except Exception:
                pass
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="mailto_fallback",
            delivered_via_smtp=False,
            mailto_url=mailto_url,
            note=f"Logged for {recipient}; configure SMTP_HOST to dispatch server-side mail automatically.",
        )

    try:
        _send_smtp_sync(
            settings=cfg,
            recipient=recipient,
            subject=subject,
            body=body,
            reply_to=reply_to,
        )
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="smtp",
            delivered_via_smtp=True,
            mailto_url=mailto_url,
            note=f"Email dispatched directly to {recipient}.",
        )
    except Exception as exc:  # pragma: no cover - defensive runtime guard
        return OwnerEmailResult(
            recipient=recipient,
            subject=subject,
            delivery_mode="mailto_fallback",
            delivered_via_smtp=False,
            mailto_url=mailto_url,
            note=f"SMTP unavailable ({exc.__class__.__name__}); recorded for {recipient} with direct mailto link.",
        )


def dispatch_webhook_alert_sync(
    *,
    settings: Settings,
    title: str,
    body: str,
    metadata: dict[str, object] | None = None,
) -> bool:
    """Best-effort webhook push (Slack/Discord/WhatsApp bridge) when WEBHOOK_ALERT_URL is configured."""
    url = settings.webhook_alert_url.strip()
    if not url:
        return False
    try:
        resp = httpx.post(
            url,
            json={"text": f"{title}\n{body}", "title": title, "body": body, "metadata": metadata or {}},
            timeout=4.0,
        )
        return resp.status_code < 400
    except Exception:
        return False
