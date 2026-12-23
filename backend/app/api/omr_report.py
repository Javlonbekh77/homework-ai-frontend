"""/api/omr/report — skaner natijalari xulosasini Telegram guruhga (ota-onalar guruhi) yuborish.

Alohida bot: OMR_BOT_TOKEN (BotFather'dan). Asosiy bot (TELEGRAM_BOT_TOKEN, webhook) ga tegilmaydi.
Guruhni topish getUpdates orqali: bot guruhga qo'shilganda Telegram "my_chat_member" xabarini yuboradi
(24 soat saqlanadi). Shuning uchun bu bot tokeniga webhook o'rnatilmasligi kerak.

  GET  /api/omr/report/status   {configured, bot, error?}     — bot ulanganmi, @username
  GET  /api/omr/report/groups   {groups: [{id, title}]}       — bot a'zo bo'lgan guruhlar
  POST /api/omr/report/send     JSON xulosa -> guruhga xabar  — matn serverda tuziladi

Himoya: LAB_PASSWORD (bo'lsa), minutiga 10 ta yuborish. Xabar matni serverda tuziladi
(ixtiyoriy matn yuborib bo'lmaydi); Telegram botni faqat u a'zo bo'lgan guruhga yozishga qo'yadi.
"""

from __future__ import annotations

import html
import json
import logging
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import deque

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.omr.router import require_lab

router = APIRouter(prefix="/omr/report", tags=["omr-report"])
log = logging.getLogger(__name__)

SEND_PER_MIN = 10
_sent: deque = deque()
_known: dict[int, str] = {}  # getUpdates 24 soatdan keyin unutadi: topilgan guruhlar shu yerda qoladi


def _token() -> str | None:
    return os.getenv("OMR_BOT_TOKEN") or None


def _call(method: str, params: dict | None = None, timeout: float = 15) -> dict:
    token = _token()
    if not token:
        raise HTTPException(503, "Bot ulanmagan: serverda OMR_BOT_TOKEN yo'q")
    data = urllib.parse.urlencode(params or {}).encode()
    req = urllib.request.Request(f"https://api.telegram.org/bot{token}/{method}", data=data)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read())
        except ValueError:
            body = {"ok": False, "description": str(e)}
    except (urllib.error.URLError, TimeoutError) as e:
        raise HTTPException(502, f"Telegram bilan aloqa yo'q: {e}") from e
    if not body.get("ok"):
        desc = str(body.get("description", "xato"))
        log.warning("Telegram %s: %s", method, desc)
        code = 409 if body.get("error_code") == 409 else 400
        raise HTTPException(code, f"Telegram: {desc}")
    return body["result"]


@router.get("/status", dependencies=[Depends(require_lab)])
async def status() -> dict:
    if not _token():
        return {"configured": False, "bot": None}
    try:
        me = await run_in_threadpool(_call, "getMe")
    except HTTPException as e:  # masalan token noto'g'ri: o'qituvchiga aniq sabab ko'rinsin
        return {"configured": True, "bot": None, "error": e.detail}
    return {"configured": True, "bot": me.get("username")}


def _scan_groups() -> list[dict]:
    updates = _call("getUpdates", {"allowed_updates": json.dumps(["message", "my_chat_member"]), "limit": 100})
    for u in updates:
        if "my_chat_member" in u:
            m = u["my_chat_member"]
            chat, st = m["chat"], m["new_chat_member"]["status"]
            if chat.get("type") in ("group", "supergroup"):
                if st in ("member", "administrator"):
                    _known[chat["id"]] = chat.get("title") or str(chat["id"])
                else:  # chiqarib yuborilgan
                    _known.pop(chat["id"], None)
        elif "message" in u:
            chat = u["message"]["chat"]
            if chat.get("type") in ("group", "supergroup"):
                _known[chat["id"]] = chat.get("title") or str(chat["id"])
            # guruh supergroup'ga aylansa eski id ishlamaydi
            if "migrate_to_chat_id" in u["message"]:
                _known.pop(chat["id"], None)
    if updates:  # o'qilganlarni tasdiqlash (keyingi so'rovda qaytmasin)
        _call("getUpdates", {"offset": updates[-1]["update_id"] + 1, "limit": 1})
    return [{"id": k, "title": v} for k, v in _known.items()]


@router.get("/groups", dependencies=[Depends(require_lab)])
async def groups() -> dict:
    return {"groups": await run_in_threadpool(_scan_groups)}


class Row(BaseModel):
    label: str = Field(max_length=60)  # ism yoki "№5"
    correct: int = Field(ge=0, le=200)
    total: int = Field(ge=1, le=200)


class Report(BaseModel):
    chat_id: int
    title: str = Field(max_length=80)
    kind: str = Field(default="test", pattern="^(test|control)$")  # control: yozma ish / uy vazifasi ("misol")
    total_q: int = Field(ge=1, le=200)
    checked: int = Field(ge=0, le=500)
    class_size: int | None = Field(default=None, ge=0, le=500)
    scores: list[int] = Field(default_factory=list, max_length=500)  # har bir o'quvchi to'g'ri javoblari
    hard: list[list[int]] = Field(default_factory=list, max_length=5)  # [[savol, xato soni], ...]
    rows: list[Row] | None = Field(default=None, max_length=500)  # ixtiyoriy: o'quvchilar ro'yxati
    grades: list[int] = Field(default_factory=list, max_length=500)  # baholar 2–5 (taqsimot uchun)


def _bar(n: int, of: int) -> str:
    return "▓" * round(8 * n / of) + "░" * (8 - round(8 * n / of)) if of else ""


def build_text(r: Report) -> str:
    e = html.escape
    lines = [f"📝 <b>{e(r.title)}</b>", f"🗓 {time.strftime('%d.%m.%Y')}", ""]
    lines.append(f"Tekshirildi: <b>{r.checked}</b>" + (f" / {r.class_size} o'quvchi" if r.class_size else " o'quvchi"))
    sc = [min(s, r.total_q) for s in r.scores]
    if sc:
        avg = sum(sc) / len(sc)
        lines.append(f"O'rtacha: <b>{avg:.1f} / {r.total_q}</b> ({round(100 * avg / r.total_q)}%)")
        lines.append(f"Eng yuqori: {max(sc)} · eng past: {min(sc)}")
        lines.append("")
        bands = [("90–100%", 0.9, 1.01), ("70–89%", 0.7, 0.9), ("50–69%", 0.5, 0.7), ("50% dan past", -1, 0.5)]
        for name, lo, hi in bands:
            n = sum(1 for s in sc if lo <= s / r.total_q < hi)
            lines.append(f"<code>{_bar(n, len(sc))}</code> {name}: {n}")
    else:
        lines.append("Kalit kiritilmagan: ball hisoblanmadi")
    g = [x for x in r.grades if 2 <= x <= 5]
    if g:
        lines.append("")
        lines.append("Baholar: " + " · ".join(f"<b>{b}</b> — {g.count(b)} ta" for b in (5, 4, 3, 2) if g.count(b)))
    item = "savol" if r.kind == "test" else "misol"
    if r.hard:
        lines.append("")
        lines.append("Eng ko'p xato: " + ", ".join(f"{q}-{item} ({n} ta)" for q, n in r.hard[:5]))
    if r.rows:
        lines.append("")
        lines.append("🏆 <b>Reyting</b>")
        medals = {1: "🥇", 2: "🥈", 3: "🥉"}
        for i, row in enumerate(sorted(r.rows, key=lambda x: -x.correct / x.total), 1):
            lines.append(f"{medals.get(i, f'{i}.')} {e(row.label)} — {row.correct}/{row.total}")
    lines += ["", "<i>SmartCheck</i>"]
    text = "\n".join(lines)
    return text if len(text) <= 4000 else text[:3990] + "\n…"


@router.post("/send", dependencies=[Depends(require_lab)])
async def send(r: Report) -> dict:
    now = time.monotonic()
    while _sent and now - _sent[0] > 60:
        _sent.popleft()
    if len(_sent) >= SEND_PER_MIN:
        raise HTTPException(429, "Juda ko'p: bir daqiqadan keyin qayta urinib ko'ring")
    _sent.append(now)
    msg = await run_in_threadpool(_call, "sendMessage", {"chat_id": r.chat_id, "text": build_text(r), "parse_mode": "HTML"})
    return {"ok": True, "message_id": msg.get("message_id")}
