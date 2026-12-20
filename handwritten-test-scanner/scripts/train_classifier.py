"""classical_ml modelini o'qitish (HOG + xususiyatlar + SVM).

    python -m scripts.train_classifier [--per-class 2500] [--exclude-writer W ...]

Ma'lumot: EMNIST byclass train + dataset/ dagi tasdiqlangan namunalar.
Baholash: EMNIST test qismi (o'qitishda ishlatilmaydi). Foydalanuvchi namunalarini yozuvchi bo'yicha
ajratish uchun --exclude-writer: o'sha yozuvchining namunalari o'qitishga kirmaydi.
"""

from __future__ import annotations

import argparse
import time

import numpy as np
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from app.config import SETTINGS
from app.core.classical_ml import ClassicalModel, class_scores, features
from app.core.recognition import SVM_FILE, reset_cache
from app.services.dataset_service import CLASSES, load_emnist, load_user_samples
from scripts.build_template_bank import aspect_of


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-class", type=int, default=2500)
    ap.add_argument("--test-per-class", type=int, default=300)
    ap.add_argument("--C", type=float, default=10.0)
    ap.add_argument("--exclude-writer", action="append", default=[])
    a = ap.parse_args()
    t = time.time()
    X, y, _ = load_emnist("train", a.per_class, seed=3)
    X, y = list(X), list(y)
    ux, uy, uw = load_user_samples()
    kept = [(x, lab) for x, lab, w in zip(ux, uy, uw) if w not in a.exclude_writer]
    for x, lab in kept:
        X.append(x); y.append(lab)
    print(f"O'qitish: {len(X)} namuna (foydalanuvchidan {len(kept)})")
    F = features(X, [aspect_of(x) for x in X])
    scaler = StandardScaler().fit(F)
    svm = SVC(C=a.C, kernel="rbf", gamma="scale", probability=True, random_state=0).fit(scaler.transform(F), y)
    model = ClassicalModel(CLASSES, scaler, svm, {"per_class": a.per_class, "user_samples": len(kept), "C": a.C})
    # SVC sinflar tartibi alfavit bo'yicha: CLASSES bilan bir xil ekanini tekshiramiz
    assert list(svm.classes_) == CLASSES, svm.classes_
    out = SETTINGS.models_dir / SVM_FILE
    model.save(out)
    reset_cache()
    print(f"Model -> {out} ({time.time() - t:.0f} s, {svm.n_support_.sum()} tayanch vektor)")

    Xt, yt, _ = load_emnist("test", a.test_per_class, seed=2)
    sc = class_scores(model, list(Xt), [aspect_of(x) for x in Xt])
    yt = np.array(yt)
    dig = np.isin(yt, list("0123456789"))
    pred = np.array(CLASSES)[sc.argmax(1)]
    pd = np.array(CLASSES[:10])[sc[:, :10].argmax(1)]
    pl = np.array(CLASSES[10:])[sc[:, 10:].argmax(1)]
    print(f"EMNIST test (classical_ml): 14 sinf {np.mean(pred == yt):.1%} | raqam o'rnida {np.mean(pd[dig] == yt[dig]):.1%}"
          f" | harf o'rnida {np.mean(pl[~dig] == yt[~dig]):.1%}")


if __name__ == "__main__":
    main()
