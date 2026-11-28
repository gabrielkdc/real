from __future__ import annotations

import time
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import create_app


def _wait_until(cond, timeout: float = 5.0) -> None:
    end = time.time() + timeout
    while not cond():
        assert time.time() < end, "background task did not run"
        time.sleep(0.02)


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_realtime.db"
    audio_dir = tmp_path / "audio_chunks"
    settings.database_path = str(db_file)
    settings.audio_chunks_dir = str(audio_dir)
    settings.telegram_bot_token = ""
    settings.telegram_default_chat_id = ""
    settings.twilio_account_sid = ""
    settings.twilio_auth_token = ""
    settings.twilio_from_number = ""
    settings.mqtt_broker_host = ""
    init_db(str(db_file))
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


def test_ws_monitor_guardian_audio_chunks_and_coercion_envelopes(client: TestClient) -> None:
    # Register victim and guardian linked as trusted contact
    client.post(
        "/api/v1/users/register",
        json={"id": "usr_victim", "alias": "Ana R.", "role": "PROTECTED", "neighborhood_zone_id": "zona_norte"},
    )
    client.post(
        "/api/v1/users/register",
        json={"id": "usr_guard", "alias": "Luis (Vecino)", "role": "GUARDIAN", "neighborhood_zone_id": "zona_norte"},
    )
    client.post(
        "/api/v1/users/usr_victim/contacts",
        json={"name": "Luis", "guardian_user_id": "usr_guard"},
    )

    with client.websocket_connect("/ws/monitor") as ws_mon, client.websocket_connect(
        "/ws/guardian/usr_guard"
    ) as ws_guard:
        # Ping/pong keepalive check
        ws_mon.send_text("ping")
        assert ws_mon.receive_json() == {"event": "pong", "data": {}}

        # 1. Trigger emergency
        trig = client.post(
            "/api/v1/emergencies/trigger",
            json={
                "user_id": "usr_victim",
                "trigger_type": "TACTILE_3_TAP",
                "confidence": 0.96,
                "location": {"lat": 28.6353, "lng": -106.0889, "accuracy_m": 9.0},
            },
        )
        assert trig.status_code == 201
        emg_id = trig.json()["emergency_id"]
        token = trig.json()["ephemeral_token"]

        mon_created = ws_mon.receive_json()
        mon_iot = ws_mon.receive_json()
        assert mon_created["event"] == "emergency.created"
        assert mon_created["data"]["emergency_id"] == emg_id
        assert mon_created["data"]["ephemeral_token"] == token
        assert mon_iot == {
            "event": "iot.updated",
            "data": {"zone_id": "zona_norte", "exterior_lights_on": True, "community_siren_on": True},
        }

        guard_created = ws_guard.receive_json()
        guard_iot = ws_guard.receive_json()
        assert guard_created["event"] == "emergency.created"
        assert guard_created["data"]["victim_alias"] == "Ana R."
        assert guard_iot["event"] == "iot.updated"

        # 2. Upload 2.5s audio chunk and verify WS broadcast + tokenized download
        fake_m4a = b"\x00\x00\x00\x18ftypM4A " + b"AUDIO_BYTES_SEQ_1"
        upload = client.post(
            f"/api/v1/emergencies/{emg_id}/audio-chunks",
            data={"seq": "1", "duration_ms": "2500"},
            files={"file": ("chunk1.m4a", fake_m4a, "audio/mp4")},
        )
        assert upload.status_code == 201
        chunk_meta = upload.json()
        assert chunk_meta["seq"] == 1
        assert f"?token={token}" in chunk_meta["url"]

        mon_audio = ws_mon.receive_json()
        guard_audio = ws_guard.receive_json()
        assert mon_audio == {
            "event": "emergency.audio_chunk",
            "data": {
                "emergency_id": emg_id,
                "seq": 1,
                "url": f"/api/v1/emergencies/{emg_id}/audio-chunks/1?token={token}",
                "duration_ms": 2500,
            },
        }
        assert guard_audio == mon_audio

        # Download blocked without valid token, allowed with valid ephemeral token
        forbidden = client.get(f"/api/v1/emergencies/{emg_id}/audio-chunks/1?token=wrong")
        assert forbidden.status_code == 403
        downloaded = client.get(chunk_meta["url"])
        assert downloaded.status_code == 200
        assert downloaded.content == fake_m4a
        assert downloaded.headers["content-type"].startswith("audio/mp4")

        # 3. Duress resolve emits emergency.coercion and MUST NOT emit emergency.resolved
        duress = client.post(f"/api/v1/emergencies/{emg_id}/resolve", json={"is_duress": True})
        assert duress.status_code == 200
        mon_coercion = ws_mon.receive_json()
        guard_coercion = ws_guard.receive_json()
        assert mon_coercion["event"] == "emergency.coercion"
        assert mon_coercion["data"]["coercion_detected"] is True
        assert guard_coercion["event"] == "emergency.coercion"

        # 4. Real resolve emits emergency.resolved (exact SDD §6.3 shape) + iot.updated off
        real = client.post(f"/api/v1/emergencies/{emg_id}/resolve", json={"is_duress": False})
        assert real.status_code == 200
        mon_resolved = ws_mon.receive_json()
        mon_iot_off = ws_mon.receive_json()
        assert mon_resolved == {
            "event": "emergency.resolved",
            "data": {"emergency_id": emg_id, "status": "RESOLVED"},
        }
        assert mon_iot_off == {
            "event": "iot.updated",
            "data": {"zone_id": "zona_norte", "exterior_lights_on": False, "community_siren_on": False},
        }


def test_telegram_twilio_parallel_dispatch_and_resilience(client: TestClient) -> None:
    settings.telegram_bot_token = "123456:TEST_TOKEN"
    settings.telegram_default_chat_id = "111222"
    settings.twilio_account_sid = "AC_TEST"
    settings.twilio_auth_token = "AUTH_TEST"
    settings.twilio_from_number = "+15550001111"

    client.post("/api/v1/users/register", json={"id": "usr_tg", "alias": "Sofía", "role": "PROTECTED"})
    client.post(
        "/api/v1/users/usr_tg/contacts",
        json={"name": "Mamá", "telegram_chat_id": "333444", "phone": "+526149998877"},
    )

    mock_resp = MagicMock()
    mock_resp.raise_for_status = MagicMock()
    mock_post = AsyncMock(return_value=mock_resp)

    with patch("httpx.AsyncClient.post", new=mock_post):
        res = client.post(
            "/api/v1/emergencies/trigger",
            json={
                "user_id": "usr_tg",
                "trigger_type": "VOICE_KEYWORD",
                "location": {"lat": 28.6353, "lng": -106.0889},
            },
        )
        assert res.status_code == 201
        # 2 telegram chats (default 111222 + contact 333444) + 1 twilio phone = 3 HTTP calls
        _wait_until(lambda: mock_post.await_count == 3)  # alerts run in background tasks
        called_urls = [call.args[0] for call in mock_post.await_args_list]
        assert sum("api.telegram.org" in u for u in called_urls) == 2
        assert sum("api.twilio.com" in u for u in called_urls) == 1

    # Verify failure resilience: even if Telegram/Twilio raise network errors, /trigger still returns 201
    with patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=RuntimeError("network down"))):
        res2 = client.post(
            "/api/v1/emergencies/trigger",
            json={"user_id": "usr_tg", "trigger_type": "KINEMATIC_FALL"},
        )
        assert res2.status_code == 201


def test_iot_command_endpoint_and_mqtt_publish(client: TestClient) -> None:
    settings.mqtt_broker_host = "mosquitto"
    settings.mqtt_broker_port = 1883

    with patch("app.services.mqtt_client._publish_sync") as mock_mqtt:
        with client.websocket_connect("/ws/monitor") as ws_mon:
            res = client.post(
                "/api/v1/iot/cuadra_04/command",
                json={"command": "ACTIVATE", "emergency_id": "emg_99"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["zone_id"] == "cuadra_04"
            assert body["exterior_lights_on"] is True
            assert body["community_siren_on"] is True

            ws_msg = ws_mon.receive_json()
            assert ws_msg == {
                "event": "iot.updated",
                "data": {
                    "zone_id": "cuadra_04",
                    "exterior_lights_on": True,
                    "community_siren_on": True,
                },
            }

            _wait_until(lambda: mock_mqtt.call_count == 1)  # publishes run in background tasks
            topic_arg = mock_mqtt.call_args.args[0]
            assert topic_arg == "aegis/zone/cuadra_04/alarm"

    state = client.get("/api/v1/iot/cuadra_04")
    assert state.status_code == 200
    assert state.json()["community_siren_on"] is True
