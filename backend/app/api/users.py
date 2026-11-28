from __future__ import annotations

import uuid
from fastapi import APIRouter, HTTPException, status

from app.config import settings
from app.database import db_session, utc_now_iso
from app.schemas import (
    ContactCreateRequest,
    ContactResponse,
    UserRegisterRequest,
    UserResponse,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserRegisterRequest) -> UserResponse:
    user_id = payload.id or f"usr_{uuid.uuid4().hex[:10]}"
    zone_id = payload.neighborhood_zone_id or settings.default_zone_id
    now = utc_now_iso()

    with db_session() as conn:
        conn.execute(
            """
            INSERT OR IGNORE INTO iot_zones (zone_id, exterior_lights_on, community_siren_on, updated_at)
            VALUES (?, 0, 0, ?)
            """,
            (zone_id, now),
        )
        existing = conn.execute("SELECT id, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE users
                SET alias = ?, role = ?, neighborhood_zone_id = ?,
                    vault_secret_hash = COALESCE(?, vault_secret_hash),
                    duress_secret_hash = COALESCE(?, duress_secret_hash)
                WHERE id = ?
                """,
                (
                    payload.alias,
                    payload.role,
                    zone_id,
                    payload.vault_secret_hash,
                    payload.duress_secret_hash,
                    user_id,
                ),
            )
            created_at = existing["created_at"]
        else:
            conn.execute(
                """
                INSERT INTO users (id, alias, role, neighborhood_zone_id, vault_secret_hash, duress_secret_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    payload.alias,
                    payload.role,
                    zone_id,
                    payload.vault_secret_hash,
                    payload.duress_secret_hash,
                    now,
                ),
            )
            created_at = now

    return UserResponse(
        id=user_id,
        alias=payload.alias,
        role=payload.role,
        neighborhood_zone_id=zone_id,
        created_at=created_at,
    )


@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: str) -> UserResponse:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        return UserResponse(
            id=row["id"],
            alias=row["alias"],
            role=row["role"],
            neighborhood_zone_id=row["neighborhood_zone_id"],
            created_at=row["created_at"],
        )


@router.get("/{user_id}/contacts", response_model=list[ContactResponse])
def list_contacts(user_id: str) -> list[ContactResponse]:
    with db_session() as conn:
        user = conn.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        rows = conn.execute(
            """
            SELECT * FROM trusted_contacts
            WHERE owner_user_id = ? AND is_active = 1
            ORDER BY created_at ASC
            """,
            (user_id,),
        ).fetchall()

    return [
        ContactResponse(
            id=r["id"],
            owner_user_id=r["owner_user_id"],
            name=r["name"],
            phone=r["phone"],
            telegram_chat_id=r["telegram_chat_id"],
            guardian_user_id=r["guardian_user_id"],
            is_active=bool(r["is_active"]),
            created_at=r["created_at"],
        )
        for r in rows
    ]


@router.post(
    "/{user_id}/contacts",
    response_model=ContactResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_contact(user_id: str, payload: ContactCreateRequest) -> ContactResponse:
    contact_id = f"cnt_{uuid.uuid4().hex[:10]}"
    now = utc_now_iso()

    with db_session() as conn:
        user = conn.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        conn.execute(
            """
            INSERT INTO trusted_contacts (
                id, owner_user_id, name, phone, telegram_chat_id, guardian_user_id, is_active, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                contact_id,
                user_id,
                payload.name,
                payload.phone,
                payload.telegram_chat_id,
                payload.guardian_user_id,
                now,
            ),
        )

    return ContactResponse(
        id=contact_id,
        owner_user_id=user_id,
        name=payload.name,
        phone=payload.phone,
        telegram_chat_id=payload.telegram_chat_id,
        guardian_user_id=payload.guardian_user_id,
        is_active=True,
        created_at=now,
    )


@router.delete("/{user_id}/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contact(user_id: str, contact_id: str) -> None:
    with db_session() as conn:
        cur = conn.execute(
            "DELETE FROM trusted_contacts WHERE id = ? AND owner_user_id = ?",
            (contact_id, user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Contact not found")
