from __future__ import annotations

import asyncio
import logging
from typing import Any

import httpx

from app.config import settings
from app.database import db_session

logger = logging.getLogger("aegis.notifications")

TRIGGER_LABELS: dict[str, str] = {
    "TACTILE_3_TAP": "Código táctil (3 golpes)",
    "VOICE_KEYWORD": "Palabra clave por voz",
    "KINEMATIC_FALL": "Caída / impacto brusco",
    "KINEMATIC_STRUGGLE": "Forcejeo detectado",
    "MULTIMODAL": "Detección multimodal (acústica + movimiento)",
    "COERCION_SEQUENCE": "Secuencia de coacción (4→2→3→1)",
    "MANUAL_TEST": "Prueba manual desde Bóveda",
}


def _load_contact_targets(user_id: str) -> tuple[list[str], list[str]]:
    telegram_chats: set[str] = set()
    phones: set[str] = set()

    if settings.telegram_default_chat_id:
        telegram_chats.add(settings.telegram_default_chat_id)

    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT telegram_chat_id, phone FROM trusted_contacts
            WHERE owner_user_id = ? AND is_active = 1
            """,
            (user_id,),
        ).fetchall()
        for row in rows:
            if row["telegram_chat_id"]:
                telegram_chats.add(str(row["telegram_chat_id"]).strip())
            if row["phone"]:
                phones.add(str(row["phone"]).strip())

    return sorted(telegram_chats), sorted(phones)


def _format_emergency_message(payload: dict[str, Any]) -> str:
    alias = payload.get("victim_alias") or payload.get("user_id") or "Usuario"
    trigger = TRIGGER_LABELS.get(str(payload.get("trigger_type", "")), str(payload.get("trigger_type", "")))
    coercion = bool(payload.get("coercion_detected"))
    header = "⚠️ ALERTA DE COACCIÓN — ChromaTap" if coercion else "🚨 ALERTA SILENCIOSA — ChromaTap"

    lines = [
        header,
        f"Persona: {alias}",
        f"Motivo: {trigger}",
    ]
    location = payload.get("location")
    if isinstance(location, dict) and location.get("lat") is not None and location.get("lng") is not None:
        lat = location["lat"]
        lng = location["lng"]
        lines.append(f"Ubicación: https://maps.google.com/?q={lat},{lng}")
    if payload.get("live_url"):
        lines.append(f"Audio y mapa en vivo: {payload['live_url']}")
    return "\n".join(lines)


def _format_coercion_message(payload: dict[str, Any]) -> str:
    alias = payload.get("victim_alias") or payload.get("user_id") or "Usuario"
    lines = [
        "⚠️ COACCIÓN DETECTADA — LA EMERGENCIA CONTINÚA ACTIVA",
        f"Persona: {alias}",
        f"ID: {payload.get('emergency_id', '')}",
        "Se intentó cancelar la alerta con la secuencia de coacción. Mantener seguimiento prioritario.",
    ]
    if payload.get("live_url"):
        lines.append(f"Audio y mapa en vivo: {payload['live_url']}")
    return "\n".join(lines)


async def _send_telegram(client: httpx.AsyncClient, chat_id: str, text: str) -> None:
    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
    resp = await client.post(
        url,
        json={
            "chat_id": chat_id,
            "text": text,
            "disable_web_page_preview": False,
        },
    )
    resp.raise_for_status()


async def _send_twilio(client: httpx.AsyncClient, to_phone: str, text: str) -> None:
    sid = settings.twilio_account_sid
    token = settings.twilio_auth_token
    from_number = settings.twilio_from_number
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    resp = await client.post(
        url,
        auth=(sid, token),
        data={
            "From": from_number,
            "To": to_phone,
            "Body": text,
        },
    )
    resp.raise_for_status()


async def dispatch_external_alerts(user_id: str, text: str) -> dict[str, int]:
    """Dispatch Telegram and optional Twilio notifications concurrently without raising."""
    telegram_chats, phones = _load_contact_targets(user_id)
    has_telegram = bool(settings.telegram_bot_token and telegram_chats)
    has_twilio = bool(
        settings.twilio_account_sid
        and settings.twilio_auth_token
        and settings.twilio_from_number
        and phones
    )

    if not has_telegram and not has_twilio:
        return {"telegram_sent": 0, "twilio_sent": 0}

    telegram_sent = 0
    twilio_sent = 0

    async with httpx.AsyncClient(timeout=8.0) as client:
        tasks: list[tuple[str, Any]] = []
        if has_telegram:
            for chat_id in telegram_chats:
                tasks.append(("telegram", _send_telegram(client, chat_id, text)))
        if has_twilio:
            for phone in phones:
                tasks.append(("twilio", _send_twilio(client, phone, text)))

        results = await asyncio.gather(*(coro for _, coro in tasks), return_exceptions=True)
        for (channel, _), result in zip(tasks, results):
            if isinstance(result, Exception):
                # Never log the exception text: httpx errors embed the URL (Telegram bot token).
                detail = (
                    f"HTTP {result.response.status_code}"
                    if isinstance(result, httpx.HTTPStatusError)
                    else type(result).__name__
                )
                logger.warning("Failed sending %s alert (%s)", channel, detail)
            elif channel == "telegram":
                telegram_sent += 1
            else:
                twilio_sent += 1

    return {"telegram_sent": telegram_sent, "twilio_sent": twilio_sent}


async def notify_emergency_created(payload: dict[str, Any]) -> dict[str, int]:
    user_id = str(payload.get("user_id", ""))
    text = _format_emergency_message(payload)
    return await dispatch_external_alerts(user_id, text)


async def notify_coercion_detected(payload: dict[str, Any]) -> dict[str, int]:
    user_id = str(payload.get("user_id", ""))
    text = _format_coercion_message(payload)
    return await dispatch_external_alerts(user_id, text)
