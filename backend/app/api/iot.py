from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.config import settings
from app.database import db_session, utc_now_iso
from app.schemas import IoTCommandRequest, IoTZoneState
from app.services.hooks import event_hooks

router = APIRouter(prefix="/iot", tags=["iot"])


@router.get("/{zone_id}", response_model=IoTZoneState)
def get_iot_zone(zone_id: str) -> IoTZoneState:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM iot_zones WHERE zone_id = ?", (zone_id,)).fetchone()
        if not row:
            if zone_id == settings.default_zone_id:
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT OR IGNORE INTO iot_zones (zone_id, exterior_lights_on, community_siren_on, updated_at)
                    VALUES (?, 0, 0, ?)
                    """,
                    (zone_id, now),
                )
                return IoTZoneState(
                    zone_id=zone_id,
                    exterior_lights_on=False,
                    community_siren_on=False,
                    updated_at=now,
                )
            raise HTTPException(status_code=404, detail="IoT zone not found")

    return IoTZoneState(
        zone_id=row["zone_id"],
        exterior_lights_on=bool(row["exterior_lights_on"]),
        community_siren_on=bool(row["community_siren_on"]),
        updated_at=row["updated_at"],
    )


@router.post("/{zone_id}/command", response_model=IoTZoneState)
async def send_iot_command(zone_id: str, payload: IoTCommandRequest) -> IoTZoneState:
    now = utc_now_iso()

    if payload.command == "ACTIVATE":
        lights = True if payload.exterior_lights_on is None else payload.exterior_lights_on
        siren = True if payload.community_siren_on is None else payload.community_siren_on
    elif payload.command == "DEACTIVATE":
        lights = False if payload.exterior_lights_on is None else payload.exterior_lights_on
        siren = False if payload.community_siren_on is None else payload.community_siren_on
    else:
        lights = bool(payload.exterior_lights_on)
        siren = bool(payload.community_siren_on)

    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO iot_zones (zone_id, exterior_lights_on, community_siren_on, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(zone_id) DO UPDATE SET
                exterior_lights_on = excluded.exterior_lights_on,
                community_siren_on = excluded.community_siren_on,
                updated_at = excluded.updated_at
            """,
            (zone_id, 1 if lights else 0, 1 if siren else 0, now),
        )

    await event_hooks.on_iot_updated(
        {
            "zone_id": zone_id,
            "exterior_lights_on": lights,
            "community_siren_on": siren,
            "emergency_id": payload.emergency_id,
            "command": payload.command,
            "updated_at": now,
        }
    )

    return IoTZoneState(
        zone_id=zone_id,
        exterior_lights_on=lights,
        community_siren_on=siren,
        updated_at=now,
    )
