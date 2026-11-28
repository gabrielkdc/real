from __future__ import annotations

import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Header, HTTPException, status

from app.config import settings
from app.database import db_session, utc_now_iso
from app.schemas import (
    TelegramInviteRequest,
    TelegramInviteResponse,
    TelegramWebhookSetupResponse,
)

logger = logging.getLogger("aegis.telegram")

router = APIRouter(prefix="/telegram", tags=["telegram"])

_cached_bot_username: str | None = None


def reset_bot_username_cache() -> None:
    global _cached_bot_username
    _cached_bot_username = None


async def _resolve_bot_username() -> str:
    global _cached_bot_username

    if settings.telegram_bot_username:
        return settings.telegram_bot_username.lstrip("@")
    if _cached_bot_username:
        return _cached_bot_username
    if not settings.telegram_bot_token:
        raise HTTPException(
            status_code=503,
            detail="TELEGRAM_BOT_TOKEN is not configured on the server",
        )

    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/getMe"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        logger.warning("Telegram getMe failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Could not resolve Telegram bot username") from exc

    username = (data.get("result") or {}).get("username")
    if not data.get("ok") or not username:
        raise HTTPException(status_code=502, detail="Telegram getMe returned no username")

    _cached_bot_username = str(username).lstrip("@")
    return _cached_bot_username


async def _send_reply(chat_id: str, text: str) -> None:
    if not settings.telegram_bot_token:
        return
    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json={"chat_id": chat_id, "text": text})
            resp.raise_for_status()
    except Exception as exc:
        # Exception text carries the URL with the bot token.
        logger.warning("Failed sending Telegram reply (%s)", type(exc).__name__)


def _extract_start_code(text: str) -> str | None:
    parts = text.strip().split(maxsplit=1)
    if not parts:
        return None
    cmd = parts[0].lower()
    if cmd != "/start" and not cmd.startswith("/start@"):
        return None
    if len(parts) < 2:
        return ""
    return parts[1].strip()


def _format_sender_name(message: dict[str, Any], fallback: str | None) -> str:
    sender = message.get("from") or {}
    first = str(sender.get("first_name") or "").strip()
    last = str(sender.get("last_name") or "").strip()
    full = " ".join(p for p in (first, last) if p).strip()
    if full:
        return full
    username = str(sender.get("username") or "").strip()
    if username:
        return f"@{username}"
    chat = message.get("chat") or {}
    title = str(chat.get("title") or "").strip()
    if title:
        return title
    return fallback or "Contacto Telegram"


@router.post(
    "/invites",
    response_model=TelegramInviteResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_telegram_invite(payload: TelegramInviteRequest) -> TelegramInviteResponse:
    bot_username = await _resolve_bot_username()
    code = f"inv_{secrets.token_urlsafe(8).replace('-', '').replace('_', '')[:10]}"
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    expires_at = (now_dt + timedelta(hours=payload.expires_in_hours)).isoformat()

    with db_session() as conn:
        user_row = conn.execute("SELECT id FROM users WHERE id = ?", (payload.user_id,)).fetchone()
        if not user_row:
            alias = payload.victim_alias or f"Usuario {payload.user_id}"
            conn.execute(
                """
                INSERT INTO users (id, alias, role, neighborhood_zone_id, created_at)
                VALUES (?, ?, 'PROTECTED', ?, ?)
                """,
                (payload.user_id, alias, settings.default_zone_id, now),
            )

        conn.execute(
            """
            INSERT INTO telegram_invites (
                code, owner_user_id, contact_name, max_uses, use_count, created_at, expires_at
            )
            VALUES (?, ?, ?, ?, 0, ?, ?)
            """,
            (code, payload.user_id, payload.contact_name, payload.max_uses, now, expires_at),
        )

    return TelegramInviteResponse(
        code=code,
        user_id=payload.user_id,
        bot_username=bot_username,
        deep_link=f"https://t.me/{bot_username}?start={code}",
        max_uses=payload.max_uses,
        use_count=0,
        created_at=now,
        expires_at=expires_at,
    )


@router.get("/invites/{user_id}", response_model=list[TelegramInviteResponse])
async def list_telegram_invites(user_id: str) -> list[TelegramInviteResponse]:
    bot_username = await _resolve_bot_username()
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT * FROM telegram_invites
            WHERE owner_user_id = ?
            ORDER BY created_at DESC
            LIMIT 20
            """,
            (user_id,),
        ).fetchall()

    return [
        TelegramInviteResponse(
            code=r["code"],
            user_id=r["owner_user_id"],
            bot_username=bot_username,
            deep_link=f"https://t.me/{bot_username}?start={r['code']}",
            max_uses=r["max_uses"],
            use_count=r["use_count"],
            created_at=r["created_at"],
            expires_at=r["expires_at"],
        )
        for r in rows
    ]


@router.post("/setup-webhook", response_model=TelegramWebhookSetupResponse)
async def setup_telegram_webhook() -> TelegramWebhookSetupResponse:
    if not settings.telegram_bot_token:
        raise HTTPException(status_code=503, detail="TELEGRAM_BOT_TOKEN is not configured")

    bot_username = await _resolve_bot_username()
    webhook_url = f"{settings.public_base_url}/api/v1/telegram/webhook"
    body: dict[str, Any] = {
        "url": webhook_url,
        "allowed_updates": ["message"],
    }
    if settings.telegram_webhook_secret:
        body["secret_token"] = settings.telegram_webhook_secret

    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/setWebhook"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=body)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        logger.warning("Telegram setWebhook failed (%s)", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Failed calling Telegram setWebhook") from exc

    return TelegramWebhookSetupResponse(
        ok=bool(data.get("ok")),
        webhook_url=webhook_url,
        bot_username=bot_username,
        description=data.get("description"),
    )


@router.post("/webhook")
async def telegram_webhook(
    update: dict[str, Any],
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
) -> dict[str, Any]:
    if settings.telegram_webhook_secret:
        if not x_telegram_bot_api_secret_token or not secrets.compare_digest(
            x_telegram_bot_api_secret_token.encode(), settings.telegram_webhook_secret.encode()
        ):
            raise HTTPException(status_code=403, detail="Invalid Telegram webhook secret")

    message = update.get("message") or update.get("edited_message")
    if not isinstance(message, dict):
        return {"ok": True, "action": "ignored"}

    chat = message.get("chat") or {}
    chat_id_raw = chat.get("id")
    text = str(message.get("text") or "")
    if chat_id_raw is None or not text:
        return {"ok": True, "action": "ignored"}

    chat_id = str(chat_id_raw)
    start_arg = _extract_start_code(text)
    if start_arg is None:
        return {"ok": True, "action": "ignored"}

    if start_arg == "":
        await _send_reply(
            chat_id,
            f"👋 ¡Hola! Para vincularte como contacto de confianza abre el enlace de invitación de ChromaTap.\n(Tu chat_id: {chat_id})",
        )
        return {"ok": True, "action": "start_without_code"}

    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()

    with db_session() as conn:
        invite = conn.execute(
            """
            SELECT i.*, u.alias AS victim_alias
            FROM telegram_invites i
            JOIN users u ON u.id = i.owner_user_id
            WHERE i.code = ?
            """,
            (start_arg,),
        ).fetchone()

        if not invite:
            await _send_reply(
                chat_id,
                "⚠️ Este enlace de invitación no es válido. Solicita uno nuevo desde la Bóveda de ChromaTap.",
            )
            return {"ok": True, "action": "invalid_code"}

        expires_dt = datetime.fromisoformat(invite["expires_at"])
        if expires_dt.tzinfo is None:
            expires_dt = expires_dt.replace(tzinfo=timezone.utc)

        if now_dt > expires_dt or invite["use_count"] >= invite["max_uses"]:
            await _send_reply(
                chat_id,
                "⚠️ Este enlace de invitación expiró o alcanzó su límite de usos. Solicita uno nuevo.",
            )
            return {"ok": True, "action": "expired_or_exhausted"}

        contact_name = _format_sender_name(message, invite["contact_name"])
        owner_user_id = invite["owner_user_id"]
        victim_alias = invite["victim_alias"]

        existing = conn.execute(
            """
            SELECT id FROM trusted_contacts
            WHERE owner_user_id = ? AND telegram_chat_id = ?
            """,
            (owner_user_id, chat_id),
        ).fetchone()

        if existing:
            conn.execute(
                """
                UPDATE trusted_contacts
                SET name = ?, is_active = 1
                WHERE id = ?
                """,
                (contact_name, existing["id"]),
            )
            contact_id = existing["id"]
            action = "relinked"
        else:
            contact_id = f"cnt_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO trusted_contacts (
                    id, owner_user_id, name, phone, telegram_chat_id, guardian_user_id, is_active, created_at
                )
                VALUES (?, ?, ?, NULL, ?, NULL, 1, ?)
                """,
                (contact_id, owner_user_id, contact_name, chat_id, now),
            )
            conn.execute(
                """
                UPDATE telegram_invites
                SET use_count = use_count + 1, last_used_at = ?
                WHERE code = ?
                """,
                (now, start_arg),
            )
            action = "linked"

    await _send_reply(
        chat_id,
        (
            f"✅ ¡Listo, {contact_name}! Quedaste vinculado como contacto de confianza de {victim_alias}.\n"
            "Cuando se active una emergencia silenciosa recibirás aquí la ubicación GPS y el enlace de audio ambiental en vivo."
        ),
    )

    return {
        "ok": True,
        "action": action,
        "contact_id": contact_id,
        "owner_user_id": owner_user_id,
    }
