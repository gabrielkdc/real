from __future__ import annotations

import json
import secrets
import sqlite3
import uuid
from fastapi import APIRouter, HTTPException, status

from app.config import settings
from app.database import db_session, payload_flag, utc_now_iso
from app.schemas import (
    AcknowledgeRequest,
    AudioChunkMetadata,
    EmergencyDetailResponse,
    IoTZoneState,
    ResolveRequest,
    ResolveResponse,
    TelemetryCreateRequest,
    TelemetryPointResponse,
    TriggerEmergencyRequest,
    TriggerEmergencyResponse,
)
from app.services.hooks import event_hooks

router = APIRouter(prefix="/emergencies", tags=["emergencies"])


def _build_emergency_detail(conn: sqlite3.Connection, row: sqlite3.Row) -> EmergencyDetailResponse:
    emergency_id = row["id"]
    token = row["ephemeral_token"]

    telemetry_rows = conn.execute(
        """
        SELECT * FROM telemetry_points
        WHERE emergency_id = ?
        ORDER BY id ASC
        """,
        (emergency_id,),
    ).fetchall()
    telemetry = [
        TelemetryPointResponse(
            id=t["id"],
            emergency_id=t["emergency_id"],
            lat=t["lat"],
            lng=t["lng"],
            accuracy_m=t["accuracy_m"],
            battery_pct=t["battery_pct"],
            recorded_at=t["recorded_at"],
        )
        for t in telemetry_rows
    ]

    chunk_rows = conn.execute(
        """
        SELECT seq, duration_ms, created_at FROM audio_chunks
        WHERE emergency_id = ?
        ORDER BY seq ASC
        """,
        (emergency_id,),
    ).fetchall()
    audio_chunks = [
        AudioChunkMetadata(
            seq=c["seq"],
            url=f"/api/v1/emergencies/{emergency_id}/audio-chunks/{c['seq']}?token={token}",
            duration_ms=c["duration_ms"],
            created_at=c["created_at"],
        )
        for c in chunk_rows
    ]

    iot_row = conn.execute(
        "SELECT * FROM iot_zones WHERE zone_id = ?", (row["iot_zone_id"],)
    ).fetchone()
    iot_state = (
        IoTZoneState(
            zone_id=iot_row["zone_id"],
            exterior_lights_on=bool(iot_row["exterior_lights_on"]),
            community_siren_on=bool(iot_row["community_siren_on"]),
            updated_at=iot_row["updated_at"],
        )
        if iot_row
        else None
    )

    return EmergencyDetailResponse(
        emergency_id=emergency_id,
        user_id=row["user_id"],
        victim_alias=row["victim_alias"],
        trigger_type=row["trigger_type"],
        status=row["status"],
        coercion_detected=bool(row["coercion_detected"]),
        confidence=row["confidence"],
        ephemeral_token=token,
        iot_zone=row["iot_zone_id"],
        iot_state=iot_state,
        sensor_summary=json.loads(row["sensor_summary_json"] or "{}"),
        payload_config=json.loads(row["payload_config_json"] or "{}"),
        latest_location=telemetry[-1] if telemetry else None,
        telemetry=telemetry,
        audio_chunks=audio_chunks,
        created_at=row["created_at"],
        acknowledged_at=row["acknowledged_at"],
        acknowledged_by=row["acknowledged_by"],
        resolved_at=row["resolved_at"],
    )


@router.post(
    "/trigger",
    response_model=TriggerEmergencyResponse,
    status_code=status.HTTP_201_CREATED,
)
async def trigger_emergency(payload: TriggerEmergencyRequest) -> TriggerEmergencyResponse:
    emergency_id = f"emg_{uuid.uuid4().hex[:10]}"
    ephemeral_token = f"tok_{secrets.token_urlsafe(16)}"
    now = payload.timestamp_utc or utc_now_iso()
    coercion = bool(payload.coercion_detected or payload.trigger_type == "COERCION_SEQUENCE")

    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id, alias, neighborhood_zone_id FROM users WHERE id = ?",
            (payload.user_id,),
        ).fetchone()

        if user_row:
            victim_alias = user_row["alias"]
            zone_id = payload.neighborhood_zone_id or user_row["neighborhood_zone_id"]
        else:
            victim_alias = payload.victim_alias or f"Usuario {payload.user_id}"
            zone_id = payload.neighborhood_zone_id or settings.default_zone_id
            conn.execute(
                """
                INSERT INTO users (id, alias, role, neighborhood_zone_id, created_at)
                VALUES (?, ?, 'PROTECTED', ?, ?)
                """,
                (payload.user_id, victim_alias, zone_id, now),
            )

        conn.execute(
            """
            INSERT INTO iot_zones (zone_id, exterior_lights_on, community_siren_on, updated_at)
            VALUES (?, 1, 1, ?)
            ON CONFLICT(zone_id) DO UPDATE SET
                exterior_lights_on = 1,
                community_siren_on = 1,
                updated_at = excluded.updated_at
            """,
            (zone_id, now),
        )

        conn.execute(
            """
            INSERT INTO emergencies (
                id, user_id, trigger_type, status, coercion_detected, confidence,
                sensor_summary_json, payload_config_json, ephemeral_token, iot_zone_id, created_at
            )
            VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                emergency_id,
                payload.user_id,
                payload.trigger_type,
                1 if coercion else 0,
                payload.confidence,
                json.dumps(payload.sensor_summary.model_dump()),
                json.dumps(payload.payload_config.model_dump()),
                ephemeral_token,
                zone_id,
                now,
            ),
        )

        if payload.location and payload.payload_config.send_gps:
            battery_pct = payload.device_state.battery_pct if payload.device_state else None
            conn.execute(
                """
                INSERT INTO telemetry_points (emergency_id, lat, lng, accuracy_m, battery_pct, recorded_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    emergency_id,
                    payload.location.lat,
                    payload.location.lng,
                    payload.location.accuracy_m,
                    battery_pct,
                    now,
                ),
            )

    live_url = f"{settings.public_base_url}/live/{ephemeral_token}"

    await event_hooks.on_emergency_created(
        {
            "emergency_id": emergency_id,
            "user_id": payload.user_id,
            "victim_alias": victim_alias,
            "trigger_type": payload.trigger_type,
            "coercion_detected": coercion,
            "confidence": payload.confidence,
            # send_gps=false: the location must not reach WS clients or Telegram either.
            "location": payload.location.model_dump() if payload.location and payload.payload_config.send_gps else None,
            "ephemeral_token": ephemeral_token,
            "iot_zone": zone_id,
            "live_url": live_url,
            "send_text": payload.payload_config.send_text,
            "created_at": now,
        }
    )
    await event_hooks.on_iot_updated(
        {
            "zone_id": zone_id,
            "exterior_lights_on": True,
            "community_siren_on": True,
            "emergency_id": emergency_id,
            "command": "ACTIVATE",
            "updated_at": now,
        }
    )

    return TriggerEmergencyResponse(
        emergency_id=emergency_id,
        user_id=payload.user_id,
        status="ACTIVE",
        trigger_type=payload.trigger_type,
        coercion_detected=coercion,
        ephemeral_token=ephemeral_token,
        iot_zone=zone_id,
        live_url=live_url,
        created_at=now,
    )


@router.get("/active", response_model=list[EmergencyDetailResponse])
def list_active_emergencies() -> list[EmergencyDetailResponse]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT e.*, u.alias AS victim_alias
            FROM emergencies e
            JOIN users u ON u.id = e.user_id
            WHERE e.status IN ('ACTIVE', 'ACKNOWLEDGED')
            ORDER BY e.created_at DESC
            """
        ).fetchall()
        return [_build_emergency_detail(conn, row) for row in rows]


@router.get("/live/{token}", response_model=EmergencyDetailResponse)
def get_emergency_by_token(token: str) -> EmergencyDetailResponse:
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT e.*, u.alias AS victim_alias
            FROM emergencies e
            JOIN users u ON u.id = e.user_id
            WHERE e.ephemeral_token = ?
            """,
            (token,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Live emergency link not found")
        return _build_emergency_detail(conn, row)


@router.get("/{emergency_id}", response_model=EmergencyDetailResponse)
def get_emergency(emergency_id: str) -> EmergencyDetailResponse:
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT e.*, u.alias AS victim_alias
            FROM emergencies e
            JOIN users u ON u.id = e.user_id
            WHERE e.id = ?
            """,
            (emergency_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Emergency not found")
        return _build_emergency_detail(conn, row)


@router.post(
    "/{emergency_id}/telemetry",
    response_model=TelemetryPointResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_telemetry(
    emergency_id: str, payload: TelemetryCreateRequest
) -> TelemetryPointResponse:
    recorded_at = payload.recorded_at or utc_now_iso()

    with db_session() as conn:
        conn.execute("BEGIN IMMEDIATE")  # status check and insert in one write transaction (vs. resolve)
        emg = conn.execute(
            "SELECT id, user_id, ephemeral_token, iot_zone_id, status, payload_config_json"
            " FROM emergencies WHERE id = ?",
            (emergency_id,),
        ).fetchone()
        if not emg:
            raise HTTPException(status_code=404, detail="Emergency not found")
        if emg["status"] == "RESOLVED":
            raise HTTPException(status_code=409, detail="Emergency already resolved")
        if not payload_flag(emg, "send_gps"):
            raise HTTPException(status_code=403, detail="GPS sharing is disabled for this emergency")

        cur = conn.execute(
            """
            INSERT INTO telemetry_points (emergency_id, lat, lng, accuracy_m, battery_pct, recorded_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                emergency_id,
                payload.lat,
                payload.lng,
                payload.accuracy_m,
                payload.battery_pct,
                recorded_at,
            ),
        )
        point_id = int(cur.lastrowid)

    point = TelemetryPointResponse(
        id=point_id,
        emergency_id=emergency_id,
        lat=payload.lat,
        lng=payload.lng,
        accuracy_m=payload.accuracy_m,
        battery_pct=payload.battery_pct,
        recorded_at=recorded_at,
    )
    await event_hooks.on_telemetry_added(
        {
            **point.model_dump(),
            "user_id": emg["user_id"],
            "ephemeral_token": emg["ephemeral_token"],
            "iot_zone": emg["iot_zone_id"],
        }
    )
    return point


@router.post("/{emergency_id}/acknowledge", response_model=EmergencyDetailResponse)
async def acknowledge_emergency(
    emergency_id: str, payload: AcknowledgeRequest
) -> EmergencyDetailResponse:
    now = utc_now_iso()

    with db_session() as conn:
        row = conn.execute("SELECT id, status FROM emergencies WHERE id = ?", (emergency_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Emergency not found")
        if row["status"] == "RESOLVED":
            raise HTTPException(status_code=409, detail="Emergency already resolved")

        conn.execute(
            """
            UPDATE emergencies
            SET status = 'ACKNOWLEDGED',
                acknowledged_at = COALESCE(acknowledged_at, ?),
                acknowledged_by = COALESCE(?, acknowledged_by)
            WHERE id = ?
            """,
            (now, payload.acknowledged_by, emergency_id),
        )
        updated = conn.execute(
            """
            SELECT e.*, u.alias AS victim_alias
            FROM emergencies e
            JOIN users u ON u.id = e.user_id
            WHERE e.id = ?
            """,
            (emergency_id,),
        ).fetchone()
        detail = _build_emergency_detail(conn, updated)

    await event_hooks.on_emergency_acknowledged(
        {
            "emergency_id": emergency_id,
            "user_id": detail.user_id,
            "ephemeral_token": detail.ephemeral_token,
            "iot_zone": detail.iot_zone,
            "acknowledged_by": payload.acknowledged_by,
            "acknowledged_at": detail.acknowledged_at,
        }
    )
    return detail


@router.post("/{emergency_id}/resolve", response_model=ResolveResponse)
async def resolve_emergency(emergency_id: str, payload: ResolveRequest) -> ResolveResponse:
    now = utc_now_iso()
    iot_turned_off_zone: str | None = None

    with db_session() as conn:
        row = conn.execute(
            """
            SELECT e.id, e.user_id, e.status, e.iot_zone_id, e.ephemeral_token, u.alias AS victim_alias
            FROM emergencies e
            JOIN users u ON u.id = e.user_id
            WHERE e.id = ?
            """,
            (emergency_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Emergency not found")

        if payload.is_duress:
            # Coercion protocol: NEVER resolve the emergency in DB.
            # Return a plausible 200 OK to the victim's phone while flagging coercion.
            conn.execute(
                """
                UPDATE emergencies
                SET coercion_detected = 1
                WHERE id = ?
                """,
                (emergency_id,),
            )
            coercion_triggered = True
        else:
            coercion_triggered = False
            conn.execute(
                """
                UPDATE emergencies
                SET status = 'RESOLVED',
                    resolved_at = ?
                WHERE id = ?
                """,
                (now, emergency_id),
            )
            if payload.turn_off_iot:
                remaining = conn.execute(
                    """
                    SELECT COUNT(*) AS cnt FROM emergencies
                    WHERE iot_zone_id = ? AND status IN ('ACTIVE', 'ACKNOWLEDGED')
                    """,
                    (row["iot_zone_id"],),
                ).fetchone()
                if remaining and remaining["cnt"] == 0:
                    conn.execute(
                        """
                        UPDATE iot_zones
                        SET exterior_lights_on = 0, community_siren_on = 0, updated_at = ?
                        WHERE zone_id = ?
                        """,
                        (now, row["iot_zone_id"]),
                    )
                    iot_turned_off_zone = row["iot_zone_id"]

    live_url = f"{settings.public_base_url}/live/{row['ephemeral_token']}"

    if coercion_triggered:
        await event_hooks.on_coercion_detected(
            {
                "emergency_id": emergency_id,
                "user_id": row["user_id"],
                "victim_alias": row["victim_alias"],
                "iot_zone": row["iot_zone_id"],
                "ephemeral_token": row["ephemeral_token"],
                "live_url": live_url,
                "coercion_detected": True,
                "message": "Intento de cancelación bajo coacción detectado",
                "timestamp_utc": now,
            }
        )
        return ResolveResponse(
            ok=True,
            emergency_id=emergency_id,
            status="RESOLVED",
            message="Emergency resolved",
        )

    await event_hooks.on_emergency_resolved(
        {
            "emergency_id": emergency_id,
            "user_id": row["user_id"],
            "iot_zone": row["iot_zone_id"],
            "ephemeral_token": row["ephemeral_token"],
            "resolved_by": payload.resolved_by,
            "resolved_at": now,
        }
    )
    if iot_turned_off_zone:
        await event_hooks.on_iot_updated(
            {
                "zone_id": iot_turned_off_zone,
                "exterior_lights_on": False,
                "community_siren_on": False,
                "command": "DEACTIVATE",
                "updated_at": now,
            }
        )

    return ResolveResponse(
        ok=True,
        emergency_id=emergency_id,
        status="RESOLVED",
        message="Emergency resolved",
    )
