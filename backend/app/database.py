from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.config import settings

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    alias TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('PROTECTED', 'GUARDIAN')),
    neighborhood_zone_id TEXT NOT NULL,
    vault_secret_hash TEXT,
    duress_secret_hash TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trusted_contacts (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    telegram_chat_id TEXT,
    guardian_user_id TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS emergencies (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED')),
    coercion_detected INTEGER NOT NULL DEFAULT 0,
    confidence REAL NOT NULL DEFAULT 1.0,
    sensor_summary_json TEXT,
    payload_config_json TEXT,
    ephemeral_token TEXT NOT NULL UNIQUE,
    iot_zone_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    acknowledged_at TEXT,
    acknowledged_by TEXT,
    resolved_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS telemetry_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emergency_id TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    accuracy_m REAL,
    battery_pct INTEGER,
    recorded_at TEXT NOT NULL,
    FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audio_chunks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emergency_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 2500,
    created_at TEXT NOT NULL,
    UNIQUE (emergency_id, seq),
    FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS iot_zones (
    zone_id TEXT PRIMARY KEY,
    exterior_lights_on INTEGER NOT NULL DEFAULT 0,
    community_siren_on INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telegram_invites (
    code TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    contact_name TEXT,
    max_uses INTEGER NOT NULL DEFAULT 10,
    use_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_used_at TEXT,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contacts_owner ON trusted_contacts(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_emergencies_status ON emergencies(status);
CREATE INDEX IF NOT EXISTS idx_emergencies_token ON emergencies(ephemeral_token);
CREATE INDEX IF NOT EXISTS idx_telemetry_emergency ON telemetry_points(emergency_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_audio_emergency ON audio_chunks(emergency_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_telegram_invites_owner ON telegram_invites(owner_user_id);
"""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def payload_flag(row: sqlite3.Row, key: str) -> bool:
    """Read a payload_config flag of an emergency row; missing keys default to True."""
    return bool(json.loads(row["payload_config_json"] or "{}").get(key, True))


def get_connection(db_path: str | None = None) -> sqlite3.Connection:
    path = db_path or settings.database_path
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session(db_path: str | None = None) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str | None = None) -> None:
    settings.ensure_dirs()
    with db_session(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        conn.execute(
            """
            INSERT OR IGNORE INTO iot_zones (zone_id, exterior_lights_on, community_siren_on, updated_at)
            VALUES (?, 0, 0, ?)
            """,
            (settings.default_zone_id, utc_now_iso()),
        )
