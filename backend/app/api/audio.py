from __future__ import annotations

import secrets
import shutil
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from fastapi import Path as PathParam
from fastapi.responses import FileResponse

from app.config import settings
from app.database import db_session, payload_flag, utc_now_iso
from app.schemas import AudioChunkMetadata
from app.services.hooks import event_hooks

router = APIRouter(prefix="/emergencies", tags=["audio"])

ALLOWED_EXTENSIONS: dict[str, str] = {
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".aac": "audio/aac",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
}


# Aliases some clients send for AAC-in-MP4; .m4a is what we store.
CONTENT_TYPE_EXTENSIONS: dict[str, str] = {
    "audio/mp4": ".m4a",
    "audio/m4a": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/aac": ".aac",
    "audio/wav": ".wav",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
}
MAX_SEQ = 100_000


def _safe_extension(filename: str | None, content_type: str | None) -> str:
    ext = Path(filename).suffix.lower() if filename else ""
    if ext:
        if ext in ALLOWED_EXTENSIONS:
            return ext
        raise HTTPException(status_code=415, detail="Unsupported audio file type")
    ct = (content_type or "").lower().split(";")[0].strip()
    if ct in CONTENT_TYPE_EXTENSIONS:
        return CONTENT_TYPE_EXTENSIONS[ct]
    raise HTTPException(status_code=415, detail="Unsupported audio file type")


def _size(path: str) -> int:
    try:
        return Path(path).stat().st_size
    except OSError:
        return 0


@router.post(
    "/{emergency_id}/audio-chunks",
    response_model=AudioChunkMetadata,
    status_code=status.HTTP_201_CREATED,
)
async def upload_audio_chunk(
    emergency_id: str,
    file: UploadFile = File(...),
    seq: int = Form(..., ge=1, le=MAX_SEQ),
    duration_ms: int = Form(2500, ge=100, le=60000),
) -> AudioChunkMetadata:
    with db_session() as conn:
        row = conn.execute(
            "SELECT id, user_id, ephemeral_token, iot_zone_id, status, payload_config_json"
            " FROM emergencies WHERE id = ?",
            (emergency_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Emergency not found")
    if row["status"] == "RESOLVED":
        raise HTTPException(status_code=409, detail="Emergency already resolved")
    if not payload_flag(row, "send_audio"):
        raise HTTPException(status_code=403, detail="Audio sharing is disabled for this emergency")

    ext = _safe_extension(file.filename, file.content_type)

    raw = await file.read(settings.audio_max_chunk_bytes + 1)  # never buffer more than max + 1 bytes
    if not raw:
        raise HTTPException(status_code=400, detail="Empty audio chunk")
    if len(raw) > settings.audio_max_chunk_bytes:
        raise HTTPException(status_code=413, detail="Audio chunk exceeds maximum allowed size")

    target_dir = Path(settings.audio_chunks_dir) / emergency_id
    target_dir.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(target_dir).free < settings.audio_min_free_bytes:
        raise HTTPException(status_code=507, detail="Insufficient storage")

    # Unique final name per upload: a failed re-upload can never touch the file the row points to.
    target_path = target_dir / f"chunk_{seq:04d}_{secrets.token_hex(4)}{ext}"
    target_path.write_bytes(raw)
    now = utc_now_iso()
    old_path: str | None = None
    try:
        with db_session() as conn:
            conn.execute("BEGIN IMMEDIATE")  # re-check status and quota in the same transaction as the insert
            status_row = conn.execute(
                "SELECT status FROM emergencies WHERE id = ?", (emergency_id,)
            ).fetchone()
            if not status_row or status_row["status"] == "RESOLVED":
                raise HTTPException(status_code=409, detail="Emergency already resolved")
            others = conn.execute(
                "SELECT seq, file_path FROM audio_chunks WHERE emergency_id = ?", (emergency_id,)
            ).fetchall()
            used = sum(_size(c["file_path"]) for c in others if c["seq"] != seq)
            if used + len(raw) > settings.audio_max_emergency_bytes:
                raise HTTPException(status_code=413, detail="Emergency audio quota exceeded")
            old_path = next((c["file_path"] for c in others if c["seq"] == seq), None)
            conn.execute(
                """
                INSERT INTO audio_chunks (emergency_id, seq, file_path, duration_ms, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(emergency_id, seq) DO UPDATE SET
                    file_path = excluded.file_path,
                    duration_ms = excluded.duration_ms,
                    created_at = excluded.created_at
                """,
                (emergency_id, seq, str(target_path), duration_ms, now),
            )
    except BaseException:  # includes a failing COMMIT on db_session exit: drop only the new file
        target_path.unlink(missing_ok=True)
        raise
    if old_path:  # committed: the replaced file is now unreferenced
        Path(old_path).unlink(missing_ok=True)

    token = row["ephemeral_token"]
    chunk_url = f"/api/v1/emergencies/{emergency_id}/audio-chunks/{seq}?token={token}"

    await event_hooks.on_audio_chunk_uploaded(
        {
            "emergency_id": emergency_id,
            "user_id": row["user_id"],
            "iot_zone": row["iot_zone_id"],
            "ephemeral_token": token,
            "seq": seq,
            "url": chunk_url,
            "duration_ms": duration_ms,
            "created_at": now,
        }
    )

    return AudioChunkMetadata(
        seq=seq,
        url=chunk_url,
        duration_ms=duration_ms,
        created_at=now,
    )


@router.get("/{emergency_id}/audio-chunks/{seq}")
def get_audio_chunk(
    emergency_id: str,
    seq: int = PathParam(..., ge=1, le=MAX_SEQ),
    token: str | None = Query(default=None),
) -> FileResponse:
    with db_session() as conn:
        emg = conn.execute(
            "SELECT ephemeral_token FROM emergencies WHERE id = ?",
            (emergency_id,),
        ).fetchone()
        if not emg:
            raise HTTPException(status_code=404, detail="Emergency not found")

        expected = emg["ephemeral_token"]
        if not token or not secrets.compare_digest(token.encode(), expected.encode()):
            raise HTTPException(status_code=403, detail="Invalid or missing ephemeral token")

        chunk = conn.execute(
            "SELECT file_path FROM audio_chunks WHERE emergency_id = ? AND seq = ?",
            (emergency_id, seq),
        ).fetchone()
        if not chunk:
            raise HTTPException(status_code=404, detail="Audio chunk not found")

    file_path = Path(chunk["file_path"])
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Audio chunk file expired or missing")

    media_type = ALLOWED_EXTENSIONS.get(file_path.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        headers={"Cache-Control": "private, max-age=300"},
    )
