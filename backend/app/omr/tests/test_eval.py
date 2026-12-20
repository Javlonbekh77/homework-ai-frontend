"""eval.py: sintetik "haqiqiy" to'plamda ishlaydi, misol raqami xato o'qilsa ham javob joylashuv bo'yicha baholanadi."""

import csv
import sys
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import proto  # noqa: E402

from app.omr import eval as ev  # noqa: E402
from app.omr.reader import Item, Shape  # noqa: E402


def test_run_on_synthetic_folder(tmp_path):
    page, truth, _ = proto.make_page(5)
    photo, _ = proto.photo_effects(page, 105)
    cv2.imwrite(str(tmp_path / "01_a.jpg"), photo)
    with (tmp_path / "labels.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["sahifa", "misol", "javob"])
        w.writerows([["01", q, a] for q, a in truth.items()] + [["01", "99", "1"]])  # 99-misol suratda yo'q
    total, reports = ev.run(tmp_path)
    assert total.labels == 7 and total.found == 6
    assert "99-misol: topilmadi" in reports[0].errors
    assert (tmp_path / "debug" / "01_a.jpg").exists()


def _item(text, y):
    s = Shape("problem", text, 0.9, (10, y, 30, 30))
    return Item(s, None)


def test_match_by_text_then_position():
    items = [_item("3", 100), _item("8", 200), _item("12", 300)]  # "5" -> "8" deb noto'g'ri o'qilgan
    got = ev.match(items, {"3": "1", "5": "2", "12": "3"})
    assert got == {0: "3", 1: "5", 2: "12"}
