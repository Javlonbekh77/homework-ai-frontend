"""bubble_sheet_reader: har bir qadam alohida, keyin butun kadr.

Blanklar haqiqiy generator (web/.../pdf.ts) bilan yaratiladi va synth_sheets orqali bo'yaladi.
"""

from __future__ import annotations

import shutil

import cv2
import numpy as np
import pytest

from app.omr import bubble_sheet_reader as R
from app.omr import sheet_layout as SL

pytest.importorskip("pymupdf")
if not shutil.which("node"):
    pytest.skip("node yo'q: blank generatori ishlamaydi", allow_module_level=True)

from app.omr.tests import synth_sheets as SY  # noqa: E402


@pytest.fixture(scope="module")
def pdfs(tmp_path_factory):
    cfgs = {
        "a4": SY.Config("A4", 1, 20, 4, 0, 1),
        "a4id": SY.Config("A4", 1, 12, 5, 1, 1),
        "a4x4": SY.Config("A4", 4, 10, 4, 0, 2),
    }
    paths = SY.build_pdfs(list(cfgs.values()), tmp_path_factory.mktemp("pdf"))
    return {k: (c, paths[c]) for k, c in cfgs.items()}


def flat_page(pdf, dpi=110):
    return cv2.cvtColor(SY.raster(pdf, dpi), cv2.COLOR_BGR2GRAY)


def painted_page(cfg, pdf, seed=1, dpi=120, hard=False):
    rng = np.random.default_rng(seed)
    page = SY.raster(pdf, dpi)
    pw, _, cells = SY.page_plan(cfg.paper, cfg.per)
    truth = [SY.fill_answers(page, rng, cfg, cell, page.shape[1] / pw, hard) for cell in cells]
    return page, truth


# ---------------------------------------------------------------- 1. belgilar

def test_markers_found_and_grouped_on_four_up_page(pdfs):
    cfg, pdf = pdfs["a4x4"]
    g = flat_page(pdf)
    ms = R.find_markers(g)
    assert len(ms) == 16
    groups = R.group_sheets(ms)
    assert len(groups) == 4 and all(gr.complete for gr in groups)


def test_group_with_one_marker_hidden(pdfs):
    cfg, pdf = pdfs["a4"]
    g = flat_page(pdf).copy()
    ms = R.find_markers(g)
    m2 = next(m for m in ms if m.id == 2)
    x0, y0 = m2.corners.min(0).astype(int) - 4
    x1, y1 = m2.corners.max(0).astype(int) + 4
    g[y0:y1, x0:x1] = 255  # o'ng-past belgi qog'oz bilan yopilgan
    groups = R.group_sheets(R.find_markers(g))
    assert len(groups) == 1 and sorted(groups[0].markers) == [0, 1, 3]
    assert R.sheet_homography(groups[0]) is not None


def test_markers_from_different_blanks_are_not_mixed(pdfs):
    cfg, pdf = pdfs["a4x4"]
    ms = R.find_markers(flat_page(pdf))
    for gr in R.group_sheets(ms):
        c = np.array([m.center for m in gr.markers.values()])
        # bitta blankning belgilari varaq choragidan chiqmaydi
        span = c.max(0) - c.min(0)
        assert span[0] < flat_page(pdf).shape[1] * 0.55


# ---------------------------------------------------------------- 2-3. gomografiya va QR

def test_homography_maps_marker_centers(pdfs):
    cfg, pdf = pdfs["a4"]
    g = flat_page(pdf)
    gr = R.group_sheets(R.find_markers(g))[0]
    H = R.sheet_homography(gr)
    pred = R.phys_to_frame(H, np.float32(SL.marker_centers_physical()))
    for i, p in enumerate(pred):
        assert np.linalg.norm(p - gr.markers[i].center) < 1.5


def test_qr_meta_read(pdfs):
    cfg, pdf = pdfs["a4id"]
    g = flat_page(pdf, 150)
    H = R.sheet_homography(R.group_sheets(R.find_markers(g))[0])
    meta = R.read_qr(g, H)
    assert meta == SY.blank_content(cfg, 0)["meta"]


def test_parse_meta_rejects_garbage():
    assert R.parse_meta("salom") is None
    assert R.parse_meta('{"v":9,"t":"x","q":20,"o":4,"var":0,"s":null,"id":0}') is None
    assert R.parse_meta('{"v":1,"t":"AB","q":20,"o":4,"var":0,"s":null,"id":0}')["q"] == 20


# ---------------------------------------------------------------- 4. yorug'lik

def test_flatten_light_removes_shadow(pdfs):
    cfg, pdf = pdfs["a4"]
    g = flat_page(pdf)
    H = R.sheet_homography(R.group_sheets(R.find_markers(g))[0])
    rect = R.rectify(g, H).astype(np.float32)
    shade = np.linspace(1.0, 0.45, rect.shape[1])[None, :]  # o'ngga qarab kuchli soya
    dark = R.flatten_light((rect * shade).astype(np.uint8))
    l = SL.sheet_layout(SL.CURRENT_VERSION, cfg.q, cfg.o, 0, 0)
    ans, _ = R.layout_bubbles(l)
    f = R.raw_fills(dark, ans)
    left, right = f[ans.xy[:, 0] < 400], f[ans.xy[:, 0] > 600]
    assert abs(float(np.median(left)) - float(np.median(right))) < 0.05


# ---------------------------------------------------------------- 5. joylashtirish

def test_refine_offsets_recovers_shift(pdfs):
    cfg, pdf = pdfs["a4"]
    g = flat_page(pdf, 150)
    H = R.sheet_homography(R.group_sheets(R.find_markers(g))[0])
    rect = R.rectify(g, H)
    shifted = cv2.warpAffine(rect, np.float32([[1, 0, 6], [0, 1, -4]]), (rect.shape[1], rect.shape[0]), borderValue=255)
    l = SL.sheet_layout(SL.CURRENT_VERSION, cfg.q, cfg.o, 0, 0)
    ans, _ = R.layout_bubbles(l)
    off = R.refine_offsets(R.flatten_light(shifted), ans)
    med = np.median(off, axis=0)
    assert abs(med[0] - 6) <= 2 and abs(med[1] + 4) <= 2


# ---------------------------------------------------------------- 6-7. bo'yalganlik va qaror

def test_fill_levels_adaptive_and_without_marks():
    raw = np.r_[np.full(30, 0.05), np.full(10, 0.9)]
    lv = R.fill_levels(raw + np.random.default_rng(0).normal(0, 0.01, 40))
    assert lv.reliable and abs(lv.empty - 0.05) < 0.03 and abs(lv.full - 0.9) < 0.05
    lv2 = R.fill_levels(np.full(40, 0.05))
    assert not lv2.reliable


@pytest.mark.parametrize(
    "fills,status,choice",
    [
        ([0.02, 0.97, 0.01, 0.0], "single", "B"),
        ([0.01, 0.02, 0.0, 0.03], "blank", None),
        ([0.95, 0.01, 0.92, 0.0], "multiple", None),
        ([0.5, 0.01, 0.0, 0.02], "unclear", None),  # yarim bo'yalgan
        ([0.25, 0.0, 0.0, 0.0], "unclear", None),  # ✓ belgisi
        ([0.97, 0.45, 0.0, 0.0], "unclear", None),  # biri to'liq, biri yarim
    ],
)
def test_decide(fills, status, choice):
    a = R.decide(np.array(fills), list("ABCD"), 1)
    assert a.status == status and a.choice == choice
    assert 0 <= a.conf <= 1


def test_decide_confidence_grows_with_margin():
    clear = R.decide(np.array([1.0, 0.0, 0.0]), list("ABC"), 1)
    close = R.decide(np.array([0.82, 0.1, 0.0]), list("ABC"), 1)
    assert clear.conf > close.conf


# ---------------------------------------------------------------- 8. jurnal raqami

def test_student_number():
    f = np.zeros(20)
    f[2], f[10 + 7] = 1.0, 0.95
    assert R.read_student_number(f)[0] == 27
    f[3] = 0.9  # o'nliklarda ikkita belgi
    assert R.read_student_number(f)[0] is None


# ---------------------------------------------------------------- 9. sifat

def test_frame_quality_flags(pdfs):
    cfg, pdf = pdfs["a4"]
    g = flat_page(pdf)
    q = R.frame_quality(g, 30)
    assert not q["blur"] and not q["dark"] and not q["too_small"]
    assert R.frame_quality(cv2.GaussianBlur(g, (0, 0), 6), 30)["blur"]
    assert R.frame_quality((g * 0.15).astype(np.uint8), 30)["dark"]
    assert R.frame_quality(g, 8)["too_small"]


# ---------------------------------------------------------------- butun kadr

def _check(sheet, truth):
    got = {a["q"]: a for a in sheet["answers"]}
    for t in truth:
        a = got[t["q"]]
        if t["status"] == "single":
            assert a["status"] in ("single", "unclear") and a["choice"] in (t["choice"], None)
        elif t["status"] == "blank":
            assert a["status"] == "blank"
        elif t["status"] == "multiple":
            assert a["status"] == "multiple"
        else:
            assert a["status"] != "single"


@pytest.mark.parametrize("rot", [0, 90, 180, 270])
def test_read_frame_any_rotation(pdfs, rot):
    cfg, pdf = pdfs["a4id"]
    page, truth = painted_page(cfg, pdf, seed=rot + 3)
    img = np.ascontiguousarray(np.rot90(page, rot // 90))
    res = R.read_frame(img)
    assert len(res["sheets"]) == 1
    sh = res["sheets"][0]
    assert sh["status"] == "ok" and sh["qr"]
    _check(sh, truth[0][0])
    assert sh["student_number"] == truth[0][1]


def test_read_frame_multiple_blanks_on_page(pdfs):
    cfg, pdf = pdfs["a4x4"]
    page, truth = painted_page(cfg, pdf, seed=5, dpi=200)
    res = R.read_frame(page)
    assert len(res["sheets"]) == 4
    # har bir blank o'z QR'i bo'yicha o'z javoblariga mos
    by_s = {s["meta"]["s"]: s for s in res["sheets"]}
    for i, (t, _, _) in enumerate(truth):
        _check(by_s[f"s{i + 1:02d}"], t)


def test_read_frame_uses_hint_when_qr_unreadable(pdfs):
    cfg, pdf = pdfs["a4"]
    page, truth = painted_page(cfg, pdf, seed=9)
    g = cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)
    H = R.sheet_homography(R.group_sheets(R.find_markers(g))[0])
    qx, qy, qs = SL.V1["contentRight"] - SL.V1["qrSize"], SL.V1["headerTop"], SL.V1["qrSize"]
    box = R.phys_to_frame(H, np.float32([[qx, qy], [qx + qs, qy + qs]])).astype(int)
    page[box[0][1] : box[1][1], box[0][0] : box[1][0]] = 255  # QR yopilgan
    res = R.read_frame(page)
    assert res["sheets"][0]["status"] == "no_qr"
    hint = SY.blank_content(cfg, 0)["meta"]
    sh = R.read_frame(page, meta_hint=hint)["sheets"][0]
    assert sh["status"] == "ok" and not sh["qr"]
    _check(sh, truth[0][0])


def test_no_sheet_in_empty_frame():
    res = R.read_frame(np.full((720, 1280, 3), 200, np.uint8))
    assert res["sheets"] == [] and res["quality"]["no_markers"]


def test_same_result_for_every_print_size(tmp_path):
    """A4, A5, A6 va printerda 70% kichraytirilgan blank: bir xil javoblar bir xil o'qiladi."""
    SY.generate_scale_suite(3, tmp_path / "s", seed=21)
    import json

    by_pair: dict[int, dict[str, list]] = {}
    for jf in sorted((tmp_path / "s").glob("*.json")):
        t = json.loads(jf.read_text())
        res = R.read_frame(cv2.imread(str(jf.with_suffix(".jpg"))), meta_hint=t["meta"])
        sh = SY.match_sheet(res, t)
        assert sh is not None and sh["status"] == "ok", jf.name
        by_pair.setdefault(t["pair"], {})[t["size_group"]] = [(a["status"], a["choice"]) for a in sh["answers"]]
        _check(sh, t["answers"])
    for groups in by_pair.values():
        assert len(groups) == 4
        assert len({tuple(v) for v in groups.values()}) == 1, groups
