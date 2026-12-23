"""Telegram Login Widget (sayt) imzosini tekshirish. Mini App initData — mavjud services/telegram_auth."""
from __future__ import annotations

import hashlib
import hmac
import os
import time

MAX_AGE = 24 * 3600


def bot_token() -> str:
    token = os.getenv("TELEGRAM_LOGIN_BOT_TOKEN") or os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise ValueError("TELEGRAM_LOGIN_BOT_TOKEN o'rnatilmagan")
    return token


def check_widget(data: dict, token: str | None = None, now: float | None = None) -> dict:
    """https://core.telegram.org/widgets/login#checking-authorization"""
    fields = {k: str(v) for k, v in data.items() if v is not None}
    got = fields.pop("hash", "")
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hashlib.sha256((token or bot_token()).encode()).digest()
    want = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not got or not hmac.compare_digest(want, got):
        raise ValueError("Telegram imzosi noto'g'ri")
    if (now or time.time()) - int(fields.get("auth_date", "0")) > MAX_AGE:
        raise ValueError("Telegram kirish muddati o'tgan")
    return {"id": int(fields["id"]), "first_name": fields.get("first_name", ""), "last_name": fields.get("last_name", ""),
            "username": fields.get("username")}
