"""/api/cloud/* — imtiyozli amallar. Har so'rovda Firebase ID token: `Authorization: Bearer <token>`.

Loglarga ism ham, rasm ham yozilmaydi — faqat uid va amal nomi.
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from google.cloud import firestore as gfs
from pydantic import BaseModel, Field

from . import fb, r2, telegram

log = logging.getLogger("smartcheck.cloud")
router = APIRouter(prefix="/cloud", tags=["cloud"])

Role = Literal["teacher", "student", "parent"]
CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # chalkash 0/O, 1/I yo'q
COLORS = ["#E8572A", "#2A9D8F", "#7B61FF", "#F4A261", "#3A86FF", "#E76F51", "#8AC926", "#FF006E"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def code(n: int = 4) -> str:
    return "".join(secrets.choice(CODE_ABC) for _ in range(n))


# ---------- kim so'rayapti ----------

class Caller(BaseModel):
    uid: str
    role: str | None = None


def caller(authorization: str = Header(default="")) -> Caller:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Kirish kerak")
    try:
        tok = fb.verify(authorization[7:])
    except Exception:
        raise HTTPException(401, "Token yaroqsiz yoki eskirgan")
    return Caller(uid=tok["uid"], role=tok.get("role"))


def need(role: str):
    def dep(c: Caller = Depends(caller)) -> Caller:
        if c.role != role:
            raise HTTPException(403, "Bu amal uchun ruxsat yo'q")
        return c
    return dep


def user_doc(uid: str) -> dict:
    snap = fb.db().collection("users").document(uid).get()
    if not snap.exists:
        raise HTTPException(404, "Foydalanuvchi topilmadi")
    return snap.to_dict()


def notify(uid: str, kind: str, title: str, body: str, href: str, role: str) -> None:
    fb.db().collection("users").document(uid).collection("notifications").add(
        {"kind": kind, "title": title, "body": body, "href": href, "role": role, "read": False, "at": now()}
    )


# ---------- holat ----------

@router.get("/config")
def config() -> dict:
    return {"emulator": fb.emulated(), "storage": r2.configured()}


# ---------- kirish ----------

class TokenOut(BaseModel):
    token: str
    uid: str
    role: str | None
    created: bool


def _new_user(full_name: str) -> dict:
    return {"full_name": full_name, "role": None, "class_ids": [], "child_ids": [],
            "avatar_color": secrets.choice(COLORS), "created_at": now()}


def _sign_in(uid: str, full_name: str, extra: dict) -> TokenOut:
    ref = fb.db().collection("users").document(uid)
    snap = ref.get()
    if snap.exists:
        data = snap.to_dict()
        if extra:
            ref.update(extra)
        role, created = data.get("role"), False
    else:
        ref.set({**_new_user(full_name or "Foydalanuvchi"), **extra})
        role, created = None, True
    log.info("cloud.sign_in uid=%s created=%s", uid, created)
    return TokenOut(token=fb.custom_token(uid, {"role": role} if role else None), uid=uid, role=role, created=created)


class TelegramIn(BaseModel):
    widget: dict | None = None  # Telegram Login Widget maydonlari (sayt)
    init_data: str | None = None  # Telegram Mini App


@router.post("/auth/telegram", response_model=TokenOut)
def auth_telegram(body: TelegramIn) -> TokenOut:
    try:
        if body.widget:
            tg = telegram.check_widget(body.widget)
        elif body.init_data:
            from app.services.telegram_auth import validate_init_data  # mavjud tekshiruv, o'zgarishsiz

            tg = validate_init_data(body.init_data)
        else:
            raise ValueError("Telegram ma'lumoti yo'q")
    except ValueError as e:
        raise HTTPException(401, str(e))
    name = f"{tg.get('first_name', '')} {tg.get('last_name', '')}".strip()
    return _sign_in(f"tg:{tg['id']}", name, {"telegram_id": tg["id"], "telegram_username": tg.get("username")})


class DevIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)


@router.post("/auth/dev", response_model=TokenOut)
def auth_dev(body: DevIn) -> TokenOut:
    """Faqat lokal emulyatorda: Telegram'siz sinov uchun kirish."""
    if not fb.emulated():
        raise HTTPException(404, "Topilmadi")
    slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-") or "user"
    return _sign_in(f"dev:{slug}", body.name.strip(), {})


class ProfileIn(BaseModel):
    full_name: str | None = Field(default=None, max_length=60)


@router.post("/me/profile")
def open_profile(body: ProfileIn, c: Caller = Depends(caller)) -> dict:
    """Email bilan kirgan foydalanuvchining profili; birinchi marta bo'lsa yaratiladi (rolsiz)."""
    ref = fb.db().collection("users").document(c.uid)
    snap = ref.get()
    if snap.exists:
        data = snap.to_dict()
        return {"role": data.get("role"), "full_name": data.get("full_name", "")}
    name = (body.full_name or "").strip() or "Foydalanuvchi"
    ref.set(_new_user(name))
    log.info("cloud.profile uid=%s created=True", c.uid)
    return {"role": None, "full_name": name}


class RoleIn(BaseModel):
    role: Role


@router.post("/me/role")
def choose_role(body: RoleIn, c: Caller = Depends(caller)) -> dict:
    """Rol bir marta tanlanadi; keyin faqat admin o'zgartiradi."""
    db = fb.db()
    ref = db.collection("users").document(c.uid)
    data = user_doc(c.uid)
    if data.get("role") and data["role"] != body.role:
        raise HTTPException(409, "Rol allaqachon tanlangan")
    updates: dict = {"role": body.role}
    if body.role == "student" and not data.get("parent_code"):
        for _ in range(10):
            pc = f"{code()}-{code()}"
            try:
                db.collection("parentCodes").document(pc).create({"student_id": c.uid})
                updates["parent_code"] = pc
                break
            except Exception:
                continue
    ref.update(updates)
    fb.set_role(c.uid, body.role)
    log.info("cloud.role uid=%s role=%s", c.uid, body.role)
    return {"role": body.role}


# ---------- sinflar ----------

class ClassIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    subject: str = Field(min_length=1, max_length=40)
    grade: int = Field(ge=1, le=11)


@router.post("/classes")
def create_class(body: ClassIn, c: Caller = Depends(need("teacher"))) -> dict:
    db = fb.db()
    me = user_doc(c.uid)
    prefix = re.sub(r"[^0-9A-Za-zА-я]", "", body.name).upper()[:3] or "SC"
    ref = db.collection("classes").document()
    for _ in range(10):
        jc = f"{prefix}-{code()}"
        try:
            db.collection("joinCodes").document(jc).create(
                {"class_id": ref.id, "class_name": body.name.strip(), "teacher_name": me.get("full_name", "")})
            break
        except Exception:
            continue
    else:
        raise HTTPException(503, "Kod yaratib bo'lmadi, qayta urinib ko'ring")
    data = {"name": body.name.strip(), "subject": body.subject, "grade": body.grade, "teacher_id": c.uid,
            "teacher_name": me.get("full_name", ""), "join_code": jc, "student_ids": [], "students": {}, "created_at": now()}
    ref.set(data)
    log.info("cloud.class_create uid=%s class=%s", c.uid, ref.id)
    return {"id": ref.id, **{k: v for k, v in data.items() if k != "created_at"}}


def _class_by_code(jc: str) -> tuple[str, dict]:
    db = fb.db()
    snap = db.collection("joinCodes").document(jc.strip().upper()).get()
    if not snap.exists:
        raise HTTPException(404, "Bunday kod topilmadi")
    cid = snap.to_dict()["class_id"]
    cls = db.collection("classes").document(cid).get()
    if not cls.exists:
        raise HTTPException(404, "Sinf topilmadi")
    return cid, cls.to_dict()


@router.get("/classes/lookup")
def lookup_class(code: str, c: Caller = Depends(caller)) -> dict:
    cid, cls = _class_by_code(code)
    return {"class_id": cid, "class_name": cls["name"], "teacher_name": cls.get("teacher_name", "")}


class JoinIn(BaseModel):
    code: str = Field(min_length=4, max_length=16)


@router.post("/classes/join")
def join_class(body: JoinIn, c: Caller = Depends(need("student"))) -> dict:
    db = fb.db()
    cid, cls = _class_by_code(body.code)
    me = user_doc(c.uid)
    if c.uid not in cls.get("student_ids", []):
        batch = db.batch()
        batch.update(db.collection("classes").document(cid),
                     {"student_ids": gfs.ArrayUnion([c.uid]), f"students.`{c.uid}`": me.get("full_name", "")})
        batch.update(db.collection("users").document(c.uid), {"class_ids": gfs.ArrayUnion([cid])})
        batch.commit()
        notify(cls["teacher_id"], "submitted", "Yangi o'quvchi", f"{me.get('full_name', '')} {cls['name']} sinfiga qo'shildi",
               f"/teacher/classes/{cid}", "teacher")
        log.info("cloud.class_join uid=%s class=%s", c.uid, cid)
    return {"class_id": cid, "class_name": cls["name"], "teacher_name": cls.get("teacher_name", "")}


class LinkIn(BaseModel):
    code: str = Field(min_length=4, max_length=16)


@router.post("/parents/link")
def link_child(body: LinkIn, c: Caller = Depends(need("parent"))) -> dict:
    db = fb.db()
    snap = db.collection("parentCodes").document(body.code.strip().upper()).get()
    if not snap.exists:
        raise HTTPException(404, "Bunday kod topilmadi")
    sid = snap.to_dict()["student_id"]
    db.collection("users").document(c.uid).update({"child_ids": gfs.ArrayUnion([sid])})
    log.info("cloud.parent_link uid=%s", c.uid)
    return {"student_id": sid}


# ---------- rasmlar (R2) ----------

class PresignIn(BaseModel):
    content_type: str
    size: int = Field(gt=0)


@router.post("/uploads/presign")
def presign(body: PresignIn, c: Caller = Depends(caller)) -> dict:
    if not r2.configured():
        raise HTTPException(503, "Rasm ombori sozlanmagan")
    if body.content_type not in r2.TYPES:
        raise HTTPException(415, "Faqat rasm (webp, jpeg, png)")
    if body.size > r2.MAX_BYTES:
        raise HTTPException(413, "Rasm juda katta (6 MB gacha)")
    key = r2.new_key(c.uid, body.content_type)
    return {"key": key, "url": r2.put_url(key, body.content_type, body.size), "headers": {"Content-Type": body.content_type}}


class ViewIn(BaseModel):
    class_id: str
    submission_id: str


@router.post("/uploads/view")
def view_pages(body: ViewIn, c: Caller = Depends(caller)) -> dict:
    """Topshiriq sahifalari: o'quvchining o'zi, sinf o'qituvchisi yoki bog'langan ota-ona ko'radi."""
    if not r2.configured():
        raise HTTPException(503, "Rasm ombori sozlanmagan")
    db = fb.db()
    cls = db.collection("classes").document(body.class_id).get()
    sub = db.collection("classes").document(body.class_id).collection("submissions").document(body.submission_id).get()
    if not cls.exists or not sub.exists:
        raise HTTPException(404, "Topilmadi")
    s = sub.to_dict()
    student = s.get("student_id")
    allowed = c.uid == student or cls.to_dict().get("teacher_id") == c.uid
    if not allowed and c.role == "parent":
        allowed = student in user_doc(c.uid).get("child_ids", [])
    if not allowed:
        raise HTTPException(403, "Bu amal uchun ruxsat yo'q")
    keys = [p.get("key", "") for p in s.get("pages", [])]
    return {"urls": [r2.get_url(k) for k in keys if r2.owner(k) == student]}
