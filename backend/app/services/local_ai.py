"""Lokal AI (Ollama + Qwen2.5-VL 7B) bilan ishlash uchun yagona joy.

Tashqi AI API (Gemini) ishlatilmaydi: rasm o'qituvchi kompyuteridagi modelga boradi.
Sozlash:
  OLLAMA_URL       standart http://127.0.0.1:11434
  OMR_VLM_MODEL    standart qwen2.5vl:7b
  LOCAL_AI_TIMEOUT bitta so'rov uchun soniya (standart 240)

Model bitta rasmni o'qiydi (16 GB xotira): parallel so'rovlar `slot()` bilan navbatga turadi.
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import threading
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import numpy as np

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
MODEL = os.getenv("OMR_VLM_MODEL", "qwen2.5vl:7b")
TIMEOUT = float(os.getenv("LOCAL_AI_TIMEOUT", "240"))
MAX_SIDE = 1280

# Model bir vaqtda bitta so'rovni bajaradi. Thread lock: threadpool'dan ham, asyncio'dan ham ishlaydi.
_lock = threading.Lock()


class VlmUnavailable(RuntimeError):
    """Ollama ishlamayapti yoki model yuklanmagan."""


def shrink(raw: bytes, max_side: int = MAX_SIDE) -> bytes:
    """Rasmni uzun tomoni max_side bo'lgan JPEG ga aylantirish (model shu o'lchamda yaxshi va tez ishlaydi)."""
    img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Rasmni o'qib bo'lmadi (JPEG, PNG yoki WebP yuboring)")
    s = max_side / max(img.shape[:2])
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    if not ok:
        raise ValueError("Rasmni o'qib bo'lmadi")
    return buf.tobytes()


def image_bytes(image: bytes | str | Path) -> bytes:
    return image if isinstance(image, (bytes, bytearray)) else Path(image).read_bytes()


def _post(path: str, body: dict, timeout: float) -> dict:
    req = urllib.request.Request(f"{OLLAMA_URL}{path}", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:  # masalan, model topilmadi (404)
        detail = e.read().decode(errors="replace")[:200]
        raise VlmUnavailable(f"Lokal AI xatosi ({e.code}): {detail}") from e
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
        raise VlmUnavailable(f"Lokal AI ({OLLAMA_URL}) ishlamayapti: {e}") from e


def chat(prompt: str, images: list[bytes | str | Path] | None = None, *, fmt: str | dict = "json",
         system: str | None = None, timeout: float | None = None, num_ctx: int = 8192,
         max_tokens: int | None = None, model: str | None = None) -> str:
    """Modelga bitta so'rov; javob matni. `fmt` = "json" yoki JSON Schema (Ollama structured output)."""
    msgs = []
    if system:
        msgs.append({"role": "system", "content": system})
    user: dict = {"role": "user", "content": prompt}
    if images:
        user["images"] = [base64.b64encode(shrink(image_bytes(i))).decode() for i in images]
    msgs.append(user)
    body = {"model": model or MODEL, "stream": False, "keep_alive": "15m", "messages": msgs,
            "options": {"temperature": 0, "num_ctx": num_ctx}}
    if max_tokens:  # model ba'zan bir xil qatorni cheksiz takrorlaydi — javobni cheklaymiz
        body["options"]["num_predict"] = max_tokens
    if fmt:
        body["format"] = fmt
    with _lock:
        out = _post("/api/chat", body, timeout or TIMEOUT)
    return str(out.get("message", {}).get("content", ""))


def chat_json(prompt: str, images: list[bytes | str | Path] | None = None, **kw) -> dict:
    """Javobni JSON sifatida; buzuq JSON bo'lsa bo'sh lug'at (chaqiruvchi o'zi "noaniq" deb belgilaydi)."""
    text = chat(prompt, images, **kw).strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    try:
        data = json.loads(text)
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {"items": data}


def status(timeout: float = 3) -> dict:
    """{ok, model, models, error?} — Ollama ishlayaptimi va kerakli model bormi."""
    try:
        req = urllib.request.Request(f"{OLLAMA_URL}/api/tags")
        with urllib.request.urlopen(req, timeout=timeout) as r:
            names = [m.get("name") for m in json.loads(r.read()).get("models", [])]
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError, ValueError) as e:
        return {"ok": False, "model": MODEL, "models": [], "error": str(e)}
    ok = MODEL in names or f"{MODEL}:latest" in names
    return {"ok": ok, "model": MODEL, "models": names, **({} if ok else {"error": f"{MODEL} modeli yuklanmagan"})}


def busy() -> bool:
    return _lock.locked()


async def run(fn, *args, **kw):
    """Sinxron AI funksiyasini event loop'ni to'smasdan bajarish."""
    return await asyncio.to_thread(fn, *args, **kw)
