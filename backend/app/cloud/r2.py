"""Cloudflare R2 (S3-mos): rasm yuklash/ko'rish uchun 10 daqiqalik imzolangan havolalar.

Kalitlar faqat env'da: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
Lokal sinovda R2_ENDPOINT moto serveriga qaraydi.
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from functools import lru_cache

TTL = 600
MAX_BYTES = 6 * 1024 * 1024
TYPES = {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}


def configured() -> bool:
    return all(os.getenv(k) for k in ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"))


def bucket() -> str:
    return os.environ["R2_BUCKET"]


@lru_cache(maxsize=1)
def client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name=os.getenv("R2_REGION", "auto"),
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def new_key(uid: str, content_type: str) -> str:
    """Fayl nomida ism yo'q: faqat egasi (uid) va tasodifiy ID."""
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    return f"u/{uid}/{month}/{uuid.uuid4().hex}.{TYPES[content_type]}"


def owner(key: str) -> str | None:
    parts = key.split("/")
    return parts[1] if len(parts) == 4 and parts[0] == "u" else None


def put_url(key: str, content_type: str, size: int) -> str:
    return client().generate_presigned_url(
        "put_object",
        Params={"Bucket": bucket(), "Key": key, "ContentType": content_type, "ContentLength": size},
        ExpiresIn=TTL,
    )


def get_url(key: str) -> str:
    return client().generate_presigned_url("get_object", Params={"Bucket": bucket(), "Key": key}, ExpiresIn=TTL)


def read(key: str) -> bytes:
    """Lokal AI uchun: rasmni server o'zi o'qiydi (worker)."""
    return client().get_object(Bucket=bucket(), Key=key)["Body"].read()
