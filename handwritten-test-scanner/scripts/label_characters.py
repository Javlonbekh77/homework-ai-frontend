"""Belgilarni qo'lda belgilash (terminalda). Rasm segmentlanadi, har bir belgi kesmasi saqlanadi va
siz uning to'g'ri qiymatini kiritasiz. Faqat siz kiritgan (tasdiqlangan) belgilar datasetga yoziladi.

    python -m scripts.label_characters RASM.jpg --writer oquvchi_07 [--mode classical_ml]

Har bir belgi uchun: tanuvchi taklifi ko'rsatiladi; Enter = taklifni qabul qilish, belgi kiritish = tuzatish,
"-" = o'tkazib yuborish, "q" = tugatish. Kesmalar debug/label_<rasm>/ da ko'rish uchun ham saqlanadi.
Keyin: python -m scripts.build_template_bank && python -m scripts.train_classifier
Veb-interfeysda ham bor: Ko'rib chiqish sahifasidagi "+data" tugmasi.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2

from app.config import SETTINGS
from app.core.preprocessing import preprocess
from app.core.segmentation import segment
from app.services import dataset_service
from app.services.recognition_service import make_glyphs
from app.utils.image_io import read_image


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--writer", required=True, help="yozuvchi kodi (dataset yozuvchi bo'yicha bo'linadi)")
    ap.add_argument("--mode", default="classical_ml")
    ap.add_argument("--variant", type=int, default=1)
    a = ap.parse_args()
    img = read_image(a.image)
    prep = preprocess(img)
    seg = segment(prep.masks[a.variant])
    glyphs = {g.id: g for g in make_glyphs(seg.components, seg.char_height, a.mode)}
    out = SETTINGS.debug_dir / f"label_{Path(a.image).stem}"
    out.mkdir(parents=True, exist_ok=True)
    saved = 0
    comps = sorted(seg.components, key=lambda c: (round(c.cy / max(1, seg.char_height)), c.x))
    print(f"{len(comps)} ta belgi. Kesmalar: {out}")
    for c in comps:
        g = glyphs[c.id]
        path = out / f"{c.id:03d}.png"
        cv2.imwrite(str(path), 255 - c.mask)
        guess = g.raw_scores[0][0] if g.raw_scores else "?"
        ans = input(f"#{c.id} ({path.name}) taklif: {guess} > ").strip()
        if ans == "q":
            break
        if ans == "-":
            continue
        label = ans or guess
        if label.upper() in "ABCD" and len(label) == 1 and not ans:
            print("  harf katta yoki kichikligini kiriting (a/A ...)")
            label = input("  > ").strip()
        try:
            dataset_service.save_sample(c.mask, label, a.writer)
            saved += 1
        except ValueError as exc:
            print(f"  o'tkazildi: {exc}")
    print(f"{saved} ta belgi datasetga qo'shildi ({SETTINGS.dataset_dir}).")


if __name__ == "__main__":
    main()
