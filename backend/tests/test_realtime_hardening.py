from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import get_connection, init_db
from app.main import create_app
from app.services import background, notifications
from app.ws.hub import WebSocketHub, ws_hub

BOT_TOKEN = "123456:SECRET_BOT_TOKEN"
M4A = ("c.m4a", b"\x00\x00\x00\x18ftypm4a ", "audio/mp4")


def _wait(cond, timeout: float = 5.0) -> None:
    end = time.time() + timeout
    while not cond():
        assert time.time() < end, "condition not met in time"
        time.sleep(0.02)


@pytest.fixture()
def telegram(monkeypatch: pytest.MonkeyPatch):
    """Telegram calls go through httpx.MockTransport; `state` lets a test set delay/status."""
    state = {"delay": 0.0, "status": 200, "requests": [], "done": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        state["requests"].append(json.loads(request.content))
        await asyncio.sleep(state["delay"])
        state["done"] += 1
        return httpx.Response(state["status"], json={"ok": True})

    real = httpx.AsyncClient
    monkeypatch.setattr(
        notifications.httpx,
        "AsyncClient",
        lambda **kw: real(transport=httpx.MockTransport(handler), **kw),
    )
    monkeypatch.setattr(settings, "telegram_bot_token", BOT_TOKEN)
    monkeypatch.setattr(settings, "telegram_default_chat_id", "111222")
    return state


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "hard.db"
    monkeypatch.setattr(settings, "database_path", str(db_file))
    monkeypatch.setattr(settings, "audio_chunks_dir", str(tmp_path / "audio"))
    monkeypatch.setattr(settings, "audio_max_chunk_bytes", 5 * 1024 * 1024)
    monkeypatch.setattr(settings, "audio_max_emergency_bytes", 100 * 1024 * 1024, raising=False)
    monkeypatch.setattr(settings, "audio_min_free_bytes", 0, raising=False)
    for name in ("telegram_bot_token", "telegram_default_chat_id", "twilio_account_sid", "mqtt_broker_host"):
        monkeypatch.setattr(settings, name, "")
    init_db(str(db_file))
    with TestClient(create_app(), raise_server_exceptions=False) as c:
        yield c


def _trigger(client: TestClient, **extra) -> dict:
    body = {"user_id": "usr_h", "trigger_type": "TACTILE_3_TAP", **extra}
    res = client.post("/api/v1/emergencies/trigger", json=body)
    assert res.status_code == 201, res.text
    return res.json()


def _upload(client: TestClient, emg: str, seq: int = 1, file=M4A, **kw):
    return client.post(
        f"/api/v1/emergencies/{emg}/audio-chunks", data={"seq": str(seq)}, files={"file": file}, **kw
    )


def _count(client: TestClient, table: str) -> int:
    con = sqlite3.connect(settings.database_path)
    try:
        return con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    finally:
        con.close()


def _files(tmp_audio: str) -> list[Path]:
    return [p for p in Path(tmp_audio).rglob("*") if p.is_file()]


# ---- 1. payload_config is honoured ---------------------------------------------------------------------------


def test_send_gps_false_hides_location_from_ws_and_telegram(client: TestClient, telegram) -> None:
    with client.websocket_connect("/ws/monitor") as ws_mon:
        _trigger(
            client,
            location={"lat": 28.6353, "lng": -106.0889},
            payload_config={"send_gps": False},
        )
        assert ws_mon.receive_json()["data"]["location"] is None
    _wait(lambda: telegram["done"] == 1)
    assert "maps.google" not in telegram["requests"][0]["text"]
    assert _count(client, "telemetry_points") == 0


def test_send_gps_and_send_audio_false_reject_uploads(client: TestClient) -> None:
    emg = _trigger(client, payload_config={"send_gps": False, "send_audio": False})["emergency_id"]
    tel = client.post(f"/api/v1/emergencies/{emg}/telemetry", json={"lat": 1.0, "lng": 2.0})
    assert tel.status_code == 403
    assert _upload(client, emg).status_code == 403
    assert _count(client, "telemetry_points") == 0 and _count(client, "audio_chunks") == 0
    assert _files(settings.audio_chunks_dir) == []


# ---- 2. nothing slow sits on the request path ----------------------------------------------------------------


def test_requests_do_not_wait_for_telegram_or_mqtt(client: TestClient, telegram, monkeypatch) -> None:
    telegram["delay"] = 2.0
    monkeypatch.setattr(settings, "mqtt_broker_host", "broker")
    with patch("app.services.mqtt_client._publish_sync", side_effect=lambda *a: time.sleep(2.0)):
        t0 = time.perf_counter()
        emg = _trigger(client)["emergency_id"]
        trigger_s = time.perf_counter() - t0

        t0 = time.perf_counter()
        assert client.post(f"/api/v1/emergencies/{emg}/resolve", json={"is_duress": True}).status_code == 200
        duress_s = time.perf_counter() - t0

        t0 = time.perf_counter()
        assert client.post(f"/api/v1/emergencies/{emg}/resolve", json={"is_duress": False}).status_code == 200
        real_s = time.perf_counter() - t0
    assert max(trigger_s, duress_s, real_s) < 0.8, (trigger_s, duress_s, real_s)


def test_background_alerts_are_drained_on_shutdown(tmp_path: Path, telegram, monkeypatch) -> None:
    db_file = tmp_path / "drain.db"
    monkeypatch.setattr(settings, "database_path", str(db_file))
    monkeypatch.setattr(settings, "audio_chunks_dir", str(tmp_path / "audio"))
    init_db(str(db_file))
    telegram["delay"] = 0.5
    with TestClient(create_app()) as c:
        _trigger(c)
        assert telegram["done"] == 0
    assert telegram["done"] == 1


def test_mqtt_publishes_stay_fifo_even_when_the_first_is_slow(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(settings, "mqtt_broker_host", "broker")
    sent: list[str] = []

    def fake_publish(topic: str, payload_json: str, host: str, port: int) -> None:
        if not sent:
            time.sleep(0.4)  # the ACTIVATE is slower than the DEACTIVATE that follows it
        sent.append(json.loads(payload_json)["command"])

    with patch("app.services.mqtt_client._publish_sync", side_effect=fake_publish):
        emg = _trigger(client)["emergency_id"]
        client.post(f"/api/v1/emergencies/{emg}/resolve", json={"is_duress": False})
        _wait(lambda: len(sent) == 2)
    assert sent == ["ACTIVATE", "DEACTIVATE"]


# ---- 3. no secrets in logs -----------------------------------------------------------------------------------


def test_logs_never_contain_bot_token_or_exception_text(client: TestClient, telegram, monkeypatch, caplog) -> None:
    caplog.set_level(logging.INFO)
    telegram["status"] = 401
    monkeypatch.setattr(settings, "mqtt_broker_host", "broker")
    with patch("app.services.mqtt_client._publish_sync", side_effect=OSError("tok_LEAK 10.9.9.9")):
        emg = _trigger(client, location={"lat": 28.6353, "lng": -106.0889})["emergency_id"]
        _wait(lambda: "MQTT publish failed" in caplog.text and "Failed sending telegram" in caplog.text)
    assert BOT_TOKEN not in caplog.text and "api.telegram.org" not in caplog.text
    assert "tok_LEAK" not in caplog.text and "10.9.9.9" not in caplog.text
    assert "28.6353" not in caplog.text
    assert "401" in caplog.text and emg


# ---- 4. upload limits ----------------------------------------------------------------------------------------


def test_uploads_after_resolve_are_409_but_duress_keeps_working(client: TestClient) -> None:
    duress = _trigger(client)["emergency_id"]
    client.post(f"/api/v1/emergencies/{duress}/resolve", json={"is_duress": True})
    assert _upload(client, duress).status_code == 201
    assert client.post(f"/api/v1/emergencies/{duress}/telemetry", json={"lat": 1.0, "lng": 2.0}).status_code == 201

    done = _trigger(client, user_id="usr_h2")["emergency_id"]
    client.post(f"/api/v1/emergencies/{done}/resolve", json={"is_duress": False})
    assert _upload(client, done).status_code == 409
    assert client.post(f"/api/v1/emergencies/{done}/telemetry", json={"lat": 1.0, "lng": 2.0}).status_code == 409


def test_resolve_racing_an_upload_leaves_no_chunk(client: TestClient) -> None:
    emg = _trigger(client)["emergency_id"]

    def resolve_then_now():
        con = sqlite3.connect(settings.database_path)
        con.execute("UPDATE emergencies SET status='RESOLVED' WHERE id=?", (emg,))
        con.commit()
        con.close()
        return "2026-01-01T00:00:00+00:00"

    with patch("app.api.audio.utc_now_iso", side_effect=resolve_then_now):
        assert _upload(client, emg).status_code == 409
    assert _count(client, "audio_chunks") == 0
    assert _files(settings.audio_chunks_dir) == []


def test_seq_bounds_chunk_cap_emergency_cap_and_disk_floor(client: TestClient, monkeypatch) -> None:
    emg = _trigger(client)["emergency_id"]
    assert _upload(client, emg, seq=0).status_code == 422
    assert _upload(client, emg, seq=100_001).status_code == 422

    monkeypatch.setattr(settings, "audio_max_chunk_bytes", 8)
    assert _upload(client, emg, file=("c.m4a", b"x" * 9, "audio/mp4")).status_code == 413

    monkeypatch.setattr(settings, "audio_max_emergency_bytes", 10, raising=False)
    six = ("c.m4a", b"x" * 6, "audio/mp4")
    assert _upload(client, emg, seq=1, file=six).status_code == 201
    assert _upload(client, emg, seq=2, file=six).status_code == 413
    assert _upload(client, emg, seq=1, file=("c.m4a", b"y" * 8, "audio/mp4")).status_code == 201  # replace

    monkeypatch.setattr(settings, "audio_min_free_bytes", 1 << 62, raising=False)
    assert _upload(client, emg, seq=3, file=six).status_code == 507
    assert len(_files(settings.audio_chunks_dir)) == 1


# ---- 5. input hardening --------------------------------------------------------------------------------------


def test_non_ascii_token_is_403_and_get_seq_is_bounded(client: TestClient) -> None:
    emg = _trigger(client)["emergency_id"]
    assert _upload(client, emg).status_code == 201
    base = f"/api/v1/emergencies/{emg}/audio-chunks"
    assert client.get(f"{base}/1", params={"token": "ñandú"}).status_code == 403
    assert client.get(f"{base}/0", params={"token": "x"}).status_code == 422
    assert client.get(f"{base}/100001", params={"token": "x"}).status_code == 422


def test_file_type_validation_and_aliases(client: TestClient) -> None:
    emg = _trigger(client)["emergency_id"]
    assert _upload(client, emg, seq=1, file=("evil.exe", b"MZ", "audio/mp4")).status_code == 415
    assert _upload(client, emg, seq=2, file=("noext", b"abc", "audio/x-m4a")).status_code == 201
    assert _upload(client, emg, seq=3, file=("c", b"abc", "audio/m4a")).status_code == 201
    assert _upload(client, emg, seq=4, file=("noext", b"abc", "application/octet-stream")).status_code == 415
    assert sorted(p.suffix for p in _files(settings.audio_chunks_dir)) == [".m4a", ".m4a"]


def test_db_failure_leaves_no_orphan_file(client: TestClient) -> None:
    emg = _trigger(client)["emergency_id"]
    with patch("app.api.audio.utc_now_iso", return_value=None):  # created_at NOT NULL -> insert fails
        assert _upload(client, emg).status_code == 500
    assert _files(settings.audio_chunks_dir) == []


def test_binary_ws_frame_does_not_kill_the_connection(client: TestClient) -> None:
    with client.websocket_connect("/ws/monitor") as ws:
        ws.send_bytes(b"\x00\x01")
        ws.send_text("ping")
        assert ws.receive_json() == {"event": "pong", "data": {}}


# ---- 6. hub isolation ----------------------------------------------------------------------------------------


class _StalledSocket:
    closed = False

    async def send_json(self, _: dict) -> None:
        await asyncio.sleep(3.0)

    async def close(self) -> None:
        self.closed = True


def test_stalled_ws_client_is_dropped_and_does_not_block_others(client: TestClient) -> None:
    stalled = _StalledSocket()
    ws_hub._monitors.add(stalled)  # type: ignore[arg-type]
    try:
        with client.websocket_connect("/ws/monitor") as healthy:
            t0 = time.perf_counter()
            _trigger(client)
            elapsed = time.perf_counter() - t0
            assert healthy.receive_json()["event"] == "emergency.created"
            assert healthy.receive_json()["event"] == "iot.updated"
        assert elapsed < 2.0, elapsed  # one 1 s timeout, not 3 s per event
        assert stalled not in ws_hub._monitors
        _wait(lambda: stalled.closed)
    finally:
        ws_hub._monitors.discard(stalled)  # type: ignore[arg-type]


def test_double_close_guard_and_bounded_close() -> None:
    class Sock(_StalledSocket):
        closes = 0

        async def close(self) -> None:
            Sock.closes += 1
            await asyncio.sleep(30)  # an unresponsive close must not outlive the 1 s bound

    async def scenario() -> float:
        hub, sock = WebSocketHub(), Sock()
        hub._monitors.add(sock)  # type: ignore[arg-type]
        await asyncio.gather(hub.broadcast_event("e", {}), hub.broadcast_event("e", {}))
        t0 = time.perf_counter()
        await background.drain(5.0)
        return time.perf_counter() - t0

    assert asyncio.run(scenario()) < 2.0
    assert Sock.closes == 1


# ---- round 2 -------------------------------------------------------------------------------------------------


def _failing_commit():
    """db_session stand-in: the first call (emergency lookup) is real, the second (the insert) fails at COMMIT."""
    from app.database import db_session

    calls = {"n": 0}

    @contextmanager
    def session():
        calls["n"] += 1
        if calls["n"] == 1:
            with db_session() as conn:
                yield conn
            return
        conn = get_connection()
        try:
            yield conn
            conn.rollback()
            raise sqlite3.OperationalError("disk I/O error")
        finally:
            conn.close()

    return session


@pytest.mark.parametrize("second", [M4A, ("c.wav", b"RIFF-second-upload", "audio/wav")])
def test_failed_commit_on_reupload_keeps_the_good_chunk(client: TestClient, second) -> None:
    emg = _trigger(client)["emergency_id"]
    assert _upload(client, emg, file=("c.m4a", b"GOOD-BYTES", "audio/mp4")).status_code == 201
    before = sorted(_files(settings.audio_chunks_dir))
    with patch("app.api.audio.db_session", _failing_commit()):
        assert _upload(client, emg, file=second).status_code == 500
    assert sorted(_files(settings.audio_chunks_dir)) == before
    assert before[0].read_bytes() == b"GOOD-BYTES"
    got = client.get(f"/api/v1/emergencies/{emg}/audio-chunks/1", params={"token": _token(client, emg)})
    assert got.status_code == 200 and got.content == b"GOOD-BYTES"
    # a later successful replacement removes the old file
    assert _upload(client, emg, file=second).status_code == 201
    assert len(_files(settings.audio_chunks_dir)) == 1


def _token(client: TestClient, emg: str) -> str:
    return client.get(f"/api/v1/emergencies/{emg}").json()["ephemeral_token"]


def test_drain_waits_for_tasks_spawned_meanwhile_and_cancels_overdue_ones() -> None:
    flags = {"second": False, "cancelled": False}

    async def second() -> None:
        await asyncio.sleep(0.2)
        flags["second"] = True

    async def first() -> None:
        await asyncio.sleep(0.2)
        background.spawn(second())

    async def overdue() -> None:
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            flags["cancelled"] = True
            raise

    async def scenario() -> float:
        background.spawn(first())
        await background.drain(3.0)
        assert flags["second"]
        background.spawn(overdue())
        t0 = time.perf_counter()
        await background.drain(0.3)
        return time.perf_counter() - t0

    assert asyncio.run(scenario()) < 1.0
    assert flags["cancelled"]  # cancellation was awaited, not just requested


def test_mqtt_outage_burst_is_latest_wins_and_zones_are_independent(monkeypatch) -> None:
    from app.services.mqtt_client import publish_iot_alarm

    monkeypatch.setattr(settings, "mqtt_broker_host", "broker")
    calls: list[tuple[str, str, float]] = []

    def fake_publish(topic: str, payload_json: str, host: str, port: int) -> None:
        if "zone_a" in topic:
            time.sleep(0.5)  # broker outage for zone_a
        calls.append((topic, json.loads(payload_json)["command"], time.perf_counter()))
        if "zone_a" in topic:
            raise OSError("down")

    async def scenario() -> float:
        t0 = time.perf_counter()
        for i in range(50):
            on = i % 2 == 0
            background.spawn(publish_iot_alarm("zone_a", exterior_lights_on=on, community_siren_on=on))
        background.spawn(publish_iot_alarm("zone_b", exterior_lights_on=True, community_siren_on=True))
        await asyncio.sleep(0.2)
        b_at = [c[2] for c in calls if "zone_b" in c[0]]
        assert b_at, "zone_b delayed by zone_a"
        await background.drain(5.0)
        return b_at[0] - t0

    with patch("app.services.mqtt_client._publish_sync", side_effect=fake_publish):
        b_delay = asyncio.run(scenario())
    a = [c for c in calls if "zone_a" in c[0]]
    assert 1 <= len(a) <= 2 and a[-1][1] == "DEACTIVATE"  # the 50th (latest) event is the last one published
    assert b_delay < 0.2, b_delay


def test_duress_and_real_resolve_are_indistinguishable(client: TestClient, telegram, monkeypatch) -> None:
    telegram["delay"] = 2.0
    monkeypatch.setattr(settings, "mqtt_broker_host", "broker")
    with patch("app.services.mqtt_client._publish_sync", side_effect=lambda *a: time.sleep(2.0)):
        ids = [_trigger(client, user_id=f"usr_{i}")["emergency_id"] for i in range(2)]
        out = []
        for emg, duress in zip(ids, (True, False)):
            stalled = _StalledSocket()
            ws_hub._monitors.add(stalled)  # type: ignore[arg-type]
            try:
                t0 = time.perf_counter()
                res = client.post(f"/api/v1/emergencies/{emg}/resolve", json={"is_duress": duress})
                out.append((res, time.perf_counter() - t0, emg))
            finally:
                ws_hub._monitors.discard(stalled)  # type: ignore[arg-type]
    (r1, t1, e1), (r2, t2, e2) = out
    assert r1.status_code == r2.status_code == 200
    assert r1.json() == json.loads(r2.text.replace(e2, e1))
    assert abs(t1 - t2) < 0.3, (t1, t2)
