"""SQLite saqlash (standart sqlite3). Xom tanish natijasi va foydalanuvchi tuzatishlari alohida jadvallarda."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

from app.config import SETTINGS

SCHEMA = """
CREATE TABLE IF NOT EXISTS scans (
    id TEXT PRIMARY KEY,
    created_at REAL NOT NULL,
    mode TEXT NOT NULL,
    expected INTEGER,
    result_json TEXT NOT NULL,          -- xom tanish natijasi (o'zgarmaydi)
    folder TEXT NOT NULL                 -- asl rasm, izohli rasm, belgi kesmalari
);
CREATE TABLE IF NOT EXISTS corrections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id TEXT NOT NULL REFERENCES scans(id),
    created_at REAL NOT NULL,
    body_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS answer_keys (
    id TEXT PRIMARY KEY,
    created_at REAL NOT NULL,
    name TEXT NOT NULL,
    answers_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grades (
    scan_id TEXT PRIMARY KEY REFERENCES scans(id),
    created_at REAL NOT NULL,
    answer_key_id TEXT NOT NULL REFERENCES answer_keys(id),
    result_json TEXT NOT NULL
);
"""

_lock = threading.Lock()


class Database:
    def __init__(self, path: Path | str):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(self.path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(SCHEMA)

    @contextmanager
    def tx(self):
        with _lock:
            try:
                yield self._conn
                self._conn.commit()
            except Exception:
                self._conn.rollback()
                raise

    # --- scans
    def add_scan(self, scan_id: str, mode: str, expected: int | None, result: dict, folder: Path) -> None:
        with self.tx() as c:
            c.execute("INSERT INTO scans VALUES (?,?,?,?,?,?)",
                      (scan_id, time.time(), mode, expected, json.dumps(result), str(folder)))

    def get_scan(self, scan_id: str) -> dict | None:
        with self.tx() as c:
            r = c.execute("SELECT * FROM scans WHERE id=?", (scan_id,)).fetchone()
        if not r:
            return None
        return {"id": r["id"], "created_at": r["created_at"], "mode": r["mode"], "expected": r["expected"],
                "result": json.loads(r["result_json"]), "folder": Path(r["folder"])}

    def list_scans(self, limit: int = 50) -> list[dict]:
        with self.tx() as c:
            rows = c.execute("SELECT id, created_at, mode, expected FROM scans ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]

    # --- corrections
    def add_corrections(self, scan_id: str, items: list[dict]) -> None:
        with self.tx() as c:
            for it in items:
                c.execute("INSERT INTO corrections (scan_id, created_at, body_json) VALUES (?,?,?)", (scan_id, time.time(), json.dumps(it)))

    def get_corrections(self, scan_id: str) -> list[dict]:
        with self.tx() as c:
            rows = c.execute("SELECT body_json, created_at FROM corrections WHERE scan_id=? ORDER BY id", (scan_id,)).fetchall()
        return [json.loads(r["body_json"]) | {"created_at": r["created_at"]} for r in rows]

    # --- answer keys
    def add_answer_key(self, name: str, answers: dict[int, str]) -> str:
        key_id = uuid.uuid4().hex[:10]
        with self.tx() as c:
            c.execute("INSERT INTO answer_keys VALUES (?,?,?,?)", (key_id, time.time(), name, json.dumps({str(k): v for k, v in answers.items()})))
        return key_id

    def get_answer_key(self, key_id: str) -> dict | None:
        with self.tx() as c:
            r = c.execute("SELECT * FROM answer_keys WHERE id=?", (key_id,)).fetchone()
        if not r:
            return None
        return {"id": r["id"], "name": r["name"], "created_at": r["created_at"],
                "answers": {int(k): v for k, v in json.loads(r["answers_json"]).items()}}

    def list_answer_keys(self) -> list[dict]:
        with self.tx() as c:
            rows = c.execute("SELECT id, name, created_at, answers_json FROM answer_keys ORDER BY created_at DESC").fetchall()
        return [{"id": r["id"], "name": r["name"], "created_at": r["created_at"], "count": len(json.loads(r["answers_json"]))} for r in rows]

    # --- grades
    def save_grade(self, scan_id: str, key_id: str, result: dict) -> None:
        with self.tx() as c:
            c.execute("INSERT OR REPLACE INTO grades VALUES (?,?,?,?)", (scan_id, time.time(), key_id, json.dumps(result)))

    def get_grade(self, scan_id: str) -> dict | None:
        with self.tx() as c:
            r = c.execute("SELECT * FROM grades WHERE scan_id=?", (scan_id,)).fetchone()
        return json.loads(r["result_json"]) if r else None


_db: Database | None = None


def get_db() -> Database:
    global _db
    if _db is None:
        _db = Database(SETTINGS.db_path)
    return _db


def set_db(db: Database) -> None:
    """Testlar uchun."""
    global _db
    _db = db
