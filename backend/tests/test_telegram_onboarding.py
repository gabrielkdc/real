from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.api.telegram import reset_bot_username_cache
from app.config import settings
from app.database import init_db
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_telegram.db"
    audio_dir = tmp_path / "audio_chunks"
    settings.database_path = str(db_file)
    settings.audio_chunks_dir = str(audio_dir)
    settings.public_base_url = "https://aegis.demo.test"
    settings.telegram_bot_token = "123456:FAKE_TOKEN"
    settings.telegram_bot_username = ""
    settings.telegram_default_chat_id = ""
    settings.telegram_webhook_secret = ""
    settings.twilio_account_sid = ""
    settings.mqtt_broker_host = ""
    reset_bot_username_cache()
    init_db(str(db_file))
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


def test_telegram_invite_webhook_links_judge_and_delivers_alert(client: TestClient) -> None:
    # Mock getMe for resolving bot username
    mock_get_resp = MagicMock()
    mock_get_resp.raise_for_status = MagicMock()
    mock_get_resp.json.return_value = {"ok": True, "result": {"username": "aegis_demo_bot"}}

    with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=mock_get_resp)):
        inv_res = client.post(
            "/api/v1/telegram/invites",
            json={"user_id": "usr_maria", "victim_alias": "María G.", "max_uses": 5},
        )
    assert inv_res.status_code == 201
    invite = inv_res.json()
    code = invite["code"]
    assert invite["bot_username"] == "aegis_demo_bot"
    assert invite["deep_link"] == f"https://t.me/aegis_demo_bot?start={code}"

    # Judge 1 taps Start on deep link -> Telegram calls webhook
    mock_post_resp = MagicMock()
    mock_post_resp.raise_for_status = MagicMock()
    mock_post_resp.json.return_value = {"ok": True}
    mock_post = AsyncMock(return_value=mock_post_resp)

    with patch("httpx.AsyncClient.post", new=mock_post):
        wh = client.post(
            "/api/v1/telegram/webhook",
            json={
                "update_id": 1001,
                "message": {
                    "chat": {"id": 777001, "type": "private"},
                    "from": {"first_name": "Juez", "last_name": "Carlos"},
                    "text": f"/start {code}",
                },
            },
        )
        assert wh.status_code == 200
        assert wh.json()["action"] == "linked"
        assert mock_post.await_count == 1
        sent_payload = mock_post.await_args_list[0].kwargs["json"]
        assert sent_payload["chat_id"] == "777001"
        assert "María G." in sent_payload["text"]

        # Same judge clicking Start again deduplicates cleanly
        wh_dup = client.post(
            "/api/v1/telegram/webhook",
            json={
                "update_id": 1002,
                "message": {
                    "chat": {"id": 777001, "type": "private"},
                    "from": {"first_name": "Juez", "last_name": "Carlos"},
                    "text": f"/start {code}",
                },
            },
        )
        assert wh_dup.status_code == 200
        assert wh_dup.json()["action"] == "relinked"

        # Judge 2 uses the SAME invite link (multi-judge demo!)
        wh_j2 = client.post(
            "/api/v1/telegram/webhook",
            json={
                "update_id": 1003,
                "message": {
                    "chat": {"id": 777002, "type": "private"},
                    "from": {"first_name": "Juez", "last_name": "Laura"},
                    "text": f"/start {code}",
                },
            },
        )
        assert wh_j2.status_code == 200
        assert wh_j2.json()["action"] == "linked"

    contacts = client.get("/api/v1/users/usr_maria/contacts").json()
    assert len(contacts) == 2
    assert {c["telegram_chat_id"] for c in contacts} == {"777001", "777002"}

    # Now trigger an emergency -> BOTH linked judges receive the real Telegram alert!
    mock_alert_post = AsyncMock(return_value=mock_post_resp)
    with patch("httpx.AsyncClient.post", new=mock_alert_post):
        trig = client.post(
            "/api/v1/emergencies/trigger",
            json={
                "user_id": "usr_maria",
                "trigger_type": "TACTILE_3_TAP",
                "location": {"lat": 28.6353, "lng": -106.0889},
            },
        )
        assert trig.status_code == 201
        assert mock_alert_post.await_count == 2
        sent_chats = {call.kwargs["json"]["chat_id"] for call in mock_alert_post.await_args_list}
        assert sent_chats == {"777001", "777002"}


def test_webhook_secret_and_setup_webhook(client: TestClient) -> None:
    settings.telegram_bot_username = "aegis_demo_bot"
    settings.telegram_webhook_secret = "super_secret_123"

    # Wrong secret rejected with 403
    bad = client.post(
        "/api/v1/telegram/webhook",
        json={"message": {"chat": {"id": 1}, "text": "/start"}},
        headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
    )
    assert bad.status_code == 403

    # Valid secret + plain /start succeeds
    mock_post_resp = MagicMock()
    mock_post_resp.raise_for_status = MagicMock()
    mock_post_resp.json.return_value = {"ok": True, "description": "Webhook was set"}
    mock_post = AsyncMock(return_value=mock_post_resp)

    with patch("httpx.AsyncClient.post", new=mock_post):
        good = client.post(
            "/api/v1/telegram/webhook",
            json={"message": {"chat": {"id": 555}, "text": "/start"}},
            headers={"X-Telegram-Bot-Api-Secret-Token": "super_secret_123"},
        )
        assert good.status_code == 200
        assert good.json()["action"] == "start_without_code"

        # Setup webhook registers PUBLIC_BASE_URL + secret_token
        setup = client.post("/api/v1/telegram/setup-webhook")
        assert setup.status_code == 200
        assert setup.json()["ok"] is True
        assert setup.json()["webhook_url"] == "https://aegis.demo.test/api/v1/telegram/webhook"
        set_wh_body = mock_post.await_args_list[-1].kwargs["json"]
        assert set_wh_body["url"] == "https://aegis.demo.test/api/v1/telegram/webhook"
        assert set_wh_body["secret_token"] == "super_secret_123"


def test_telegram_failures_do_not_log_the_bot_token_and_bad_secret_is_403(tmp_path, monkeypatch, caplog):
    import httpx

    from app.api import telegram

    for key, value in {
        "database_path": str(tmp_path / "t.db"),
        "telegram_bot_token": "SECRETBOT",
        "telegram_bot_username": "",
        "telegram_webhook_secret": "s3",
    }.items():
        monkeypatch.setitem(settings.__dict__, key, value)
    telegram.reset_bot_username_cache()
    real = httpx.AsyncClient
    monkeypatch.setattr(
        telegram.httpx,
        "AsyncClient",
        lambda **_: real(transport=httpx.MockTransport(lambda r: httpx.Response(401, request=r))),
    )
    secret_header = "X-Telegram-Bot-Api-Secret-Token"
    with TestClient(create_app()) as client:
        assert client.post("/api/v1/telegram/invites", json={"user_id": "u"}).status_code == 502
        update = {"message": {"chat": {"id": 1}, "text": "/start bad"}}
        assert client.post("/api/v1/telegram/webhook", json=update, headers={secret_header: "s3"}).status_code == 200
        assert (
            client.post("/api/v1/telegram/webhook", json=update, headers={secret_header: b"\xf1"}).status_code == 403
        )
    assert "SECRETBOT" not in caplog.text
    assert "Failed sending Telegram reply" in caplog.text
