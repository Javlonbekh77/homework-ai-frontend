"""Firebase Admin: haqiqiy loyiha (kalit env'da) yoki lokal emulyator (FIREBASE_AUTH_EMULATOR_HOST)."""
from __future__ import annotations

import os
from functools import lru_cache

import firebase_admin
from firebase_admin import auth, credentials, firestore
from firebase_admin import _utils as _fb_utils

APP_NAME = "smartcheck-cloud"


def emulated() -> bool:
    return bool(os.getenv("FIREBASE_AUTH_EMULATOR_HOST") and os.getenv("FIRESTORE_EMULATOR_HOST"))


class _EmulatorCredential(credentials.Base):
    """Emulyator kalit so'ramaydi; firebase_admin'ning o'z emulyator "kaliti"."""

    def get_credential(self):
        return _fb_utils.EmulatorAdminCredentials()


@lru_cache(maxsize=1)
def app() -> firebase_admin.App:
    if emulated():
        project = os.getenv("FIREBASE_PROJECT_ID", "demo-smartcheck")
        return firebase_admin.initialize_app(_EmulatorCredential(), {"projectId": project}, name=APP_NAME)
    # haqiqiy loyiha: mavjud backend'dagi kalit o'qish tartibidan foydalanamiz (o'zgartirmasdan)
    from app.services.firebase_service import _get_service_account_json

    path = os.getenv("FIREBASE_CREDENTIALS_PATH")  # kompyuterdagi kalit fayli
    info = _get_service_account_json() or (path if path and os.path.exists(path) else None)
    if not info:
        raise RuntimeError("Firebase kaliti topilmadi: FIREBASE_SERVICE_ACCOUNT_BASE64 yoki FIREBASE_SERVICE_ACCOUNT_JSON")
    return firebase_admin.initialize_app(credentials.Certificate(info), name=APP_NAME)


def db():
    return firestore.client(app())


def verify(id_token: str) -> dict:
    return auth.verify_id_token(id_token, app=app())


def custom_token(uid: str, claims: dict | None = None) -> str:
    tok = auth.create_custom_token(uid, claims or None, app=app())
    return tok.decode() if isinstance(tok, bytes) else tok


def set_role(uid: str, role: str) -> None:
    try:
        auth.get_user(uid, app=app())
    except auth.UserNotFoundError:
        auth.create_user(uid=uid, app=app())
    auth.set_custom_user_claims(uid, {"role": role}, app=app())
