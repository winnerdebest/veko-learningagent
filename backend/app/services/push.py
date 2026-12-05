from datetime import datetime, timezone
import logging
from typing import Any, Callable

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal, UserPushTokenRow, UserRow, init_db

logger = logging.getLogger("veko.push")
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PushService:
    """Expo Push Token registry and lightweight async Expo Push Service sender."""

    def __init__(self, session_factory: Callable[[], Session] = SessionLocal) -> None:
        self._session_factory = session_factory

    def register_token(self, user_id: str, token: str, platform: str = "unknown") -> bool:
        tok = (token or "").strip()
        if not tok or len(tok) > 250:
            return False
        plat = (platform or "unknown").strip().lower()[:32]
        with self._session_factory() as db:
            if db.get(UserRow, user_id) is None:
                db.add(UserRow(id=user_id, is_guest=True))
                db.flush()
            row = db.get(UserPushTokenRow, tok)
            if row is None:
                row = UserPushTokenRow(
                    token=tok,
                    user_id=user_id,
                    platform=plat,
                    enabled=True,
                    updated_at=_utcnow(),
                )
                db.add(row)
            else:
                row.user_id = user_id
                row.platform = plat
                row.enabled = True
                row.updated_at = _utcnow()
            db.commit()
        return True

    def unregister_token(self, user_id: str, token: str | None = None) -> int:
        with self._session_factory() as db:
            if token and token.strip():
                row = db.get(UserPushTokenRow, token.strip())
                if row and row.user_id == user_id:
                    db.delete(row)
                    db.commit()
                    return 1
                return 0
            rows = db.scalars(
                select(UserPushTokenRow).where(UserPushTokenRow.user_id == user_id)
            ).all()
            count = len(rows)
            for r in rows:
                db.delete(r)
            if count:
                db.commit()
            return count

    def list_user_tokens(self, user_id: str) -> list[str]:
        with self._session_factory() as db:
            rows = db.scalars(
                select(UserPushTokenRow.token).where(
                    UserPushTokenRow.user_id == user_id,
                    UserPushTokenRow.enabled.is_(True),
                )
            ).all()
            return [str(t) for t in rows]

    async def notify_user(
        self,
        user_id: str,
        *,
        title: str,
        body: str,
        data: dict[str, Any] | None = None,
    ) -> int:
        tokens = self.list_user_tokens(user_id)
        if not tokens:
            return 0
        messages = [
            {
                "to": tok,
                "sound": "default",
                "title": title,
                "body": body,
                "data": data or {},
            }
            for tok in tokens
        ]
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    EXPO_PUSH_URL,
                    json=messages,
                    headers={
                        "Accept": "application/json",
                        "Content-Type": "application/json",
                    },
                )
            if resp.status_code >= 400:
                logger.warning("Expo push failed (%s): %s", resp.status_code, resp.text[:300])
                return 0
            return len(messages)
        except Exception as exc:
            logger.warning("Expo push error for user=%s: %s", user_id, exc)
            return 0


init_db()
push_service = PushService()
