"""/api/omr/sheet/read-frame: blank surati -> javoblar."""

from __future__ import annotations

import json
import shutil

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

pytest.importorskip("pymupdf")
if not shutil.which("node"):
    pytest.skip("node yo'q", allow_module_level=True)

from app.api import omr_sheet  # noqa: E402
from app.omr.tests import synth_sheets as SY  # noqa: E402


@pytest.fixture(scope="module")
def client():
    app = FastAPI()
    app.include_router(omr_sheet.router, prefix="/api")
    return TestClient(app)


@pytest.fixture(scope="module")
def sheet_jpeg(tmp_path_factory):
    cfg = SY.Config("A4", 1, 10, 4, 1, 1)
    pdf = SY.build_pdfs([cfg], tmp_path_factory.mktemp("pdf"))[cfg]
    page = SY.raster(pdf, 110)
    ok, buf = cv2.imencode(".jpg", page, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return cfg, buf.tobytes()


def test_read_frame_ok(client, sheet_jpeg):
    cfg, data = sheet_jpeg
    omr_sheet._hits.clear()
    r = client.post("/api/omr/sheet/read-frame", files={"frame": ("f.jpg", data, "image/jpeg")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["sheets"]) == 1
    sh = body["sheets"][0]
    assert sh["status"] == "ok" and sh["meta"]["q"] == 10 and len(sh["answers"]) == 10
    assert all(a["status"] == "blank" for a in sh["answers"])
    assert sh["skew"] < 0.05 and "levels" not in sh


def test_meta_hint_validated(client, sheet_jpeg):
    _, data = sheet_jpeg
    omr_sheet._hits.clear()
    r = client.post("/api/omr/sheet/read-frame", files={"frame": ("f.jpg", data, "image/jpeg")}, data={"meta_hint": "{bad"})
    assert r.status_code == 422
    hint = json.dumps({"v": 1, "t": "X", "q": 10, "o": 4, "var": 0, "s": None, "id": 1})
    r = client.post("/api/omr/sheet/read-frame", files={"frame": ("f.jpg", data, "image/jpeg")}, data={"meta_hint": hint})
    assert r.status_code == 200


def test_bad_image_and_rate_limit(client):
    omr_sheet._hits.clear()
    r = client.post("/api/omr/sheet/read-frame", files={"frame": ("f.jpg", b"not an image", "image/jpeg")})
    assert r.status_code == 415
    blank = cv2.imencode(".jpg", np.full((100, 100, 3), 255, np.uint8))[1].tobytes()
    codes = [client.post("/api/omr/sheet/read-frame", files={"frame": ("f.jpg", blank, "image/jpeg")}).status_code for _ in range(8)]
    assert 429 in codes
