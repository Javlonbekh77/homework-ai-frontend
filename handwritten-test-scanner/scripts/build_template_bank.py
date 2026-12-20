"""Andozalar bankini qurish (strict_algorithm uchun).

    python -m scripts.build_template_bank [--per-class 1500] [--templates 40]

Manba: EMNIST byclass (train qismi) + dataset/ dagi tasdiqlangan namunalar.
Har bir sinf uchun ko'p namunadan KMeans bilan xilma-xil haqiqiy namunalar tanlanadi (o'rtacha
rasm emas, eng yaqin haqiqiy namuna). Foydalanuvchi namunalari hammasi andoza bo'ladi.
Oxirida EMNIST test qismida aniqlik chiqadi.
"""

from __future__ import annotations

import argparse
import time

import numpy as np
from sklearn.cluster import KMeans

from app.config import SETTINGS
from app.core.features import hog, structure
from app.core.recognition import BANK_FILE, reset_cache
from app.core.template_matching import TemplateBank, _unit, class_scores
from app.services.dataset_service import CLASSES, CLASS_INDEX, load_emnist, load_user_samples


def aspect_of(img: np.ndarray) -> float:
    ys, xs = np.nonzero(img > 0.3)
    return float((np.ptp(ys) + 1) / (np.ptp(xs) + 1)) if len(xs) else 1.0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-class", type=int, default=1500)
    ap.add_argument("--templates", type=int, default=40)
    ap.add_argument("--test-per-class", type=int, default=300)
    a = ap.parse_args()
    t = time.time()
    X, y, _ = load_emnist("train", a.per_class, seed=1)
    y_idx = np.array([CLASS_INDEX[c] for c in y])
    print(f"EMNIST train: {len(X)} ta namuna ({time.time() - t:.0f} s)")

    hogs = _unit(np.stack([hog(x) for x in X]))
    structs = np.stack([structure(x, aspect_of(x)).vector() for x in X])
    imgs, labs, hs = [], [], []
    s_mean, s_std = [], []
    for c in range(len(CLASSES)):
        idx = np.nonzero(y_idx == c)[0]
        km = KMeans(n_clusters=min(a.templates, len(idx)), n_init=3, random_state=0).fit(hogs[idx])
        chosen = {int(idx[np.argmax(hogs[idx] @ _unit(center))]) for center in km.cluster_centers_}
        for i in sorted(chosen):
            imgs.append(X[i]); labs.append(c); hs.append(hogs[i])
        s_mean.append(structs[idx].mean(0))
        s_std.append(structs[idx].std(0) + 0.05)

    ux, uy, _ = load_user_samples()
    for x, lab in zip(ux, uy):
        imgs.append(x); labs.append(CLASS_INDEX[lab]); hs.append(_unit(hog(x)))
    bank = TemplateBank(CLASSES, np.stack(imgs).astype(np.float32), np.array(labs), np.stack(hs).astype(np.float32),
                        np.stack(s_mean).astype(np.float32), np.stack(s_std).astype(np.float32))
    out = SETTINGS.models_dir / BANK_FILE
    bank.save(out)
    reset_cache()
    print(f"Bank: {len(imgs)} andoza ({len(ux)} tasi foydalanuvchidan) -> {out}")

    Xt, yt, _ = load_emnist("test", a.test_per_class, seed=2)
    sc = class_scores(bank, list(Xt), [aspect_of(x) for x in Xt])
    pred = np.array(CLASSES)[sc.argmax(1)]
    yt = np.array(yt)
    dig = np.isin(yt, list("0123456789"))
    # kontekstda: raqam o'rnida faqat raqamlar, harf o'rnida faqat harflar solishtiriladi
    pd = np.array(CLASSES[:10])[sc[:, :10].argmax(1)]
    pl = np.array(CLASSES[10:])[sc[:, 10:].argmax(1)]
    print(f"EMNIST test (strict): 14 sinf {np.mean(pred == yt):.1%} | raqam o'rnida {np.mean(pd[dig] == yt[dig]):.1%}"
          f" | harf o'rnida {np.mean(pl[~dig] == yt[~dig]):.1%} | {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
