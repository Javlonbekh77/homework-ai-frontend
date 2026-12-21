"""Bitta 14 sinfli CNN (0-9, a-d): EMNIST + foydalanuvchi namunalari. Joy qoidasi = logitlarni rol bo'yicha niqoblash.

Sinovlar:
  A) faqat EMNIST (sozlashsiz, bizning arxitektura) — solishtirish uchun;
  B) EMNIST + namunalar (sozlangan);
  C) faqat namunalar (EMNIST'siz) — oz ma'lumot nima beradi;
Toza namunalar 2 bo'lakli kross-validatsiya bilan (har belgining 1-qatori / 2-qatori), 3-sahifa esa
hamma namunalar bilan o'qitilgan model bilan baholanadi (3-sahifa o'qitishda ishlatilmaydi).
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F

import evaluate as E
from app.omr.digits import normalize
from app.omr.training.train_digits import DigitNet, augment
from app.omr.training.train_letters import read_idx

EMNIST = Path("/Users/jasur/Desktop/SmartCheck/.emnist")
CLASSES = E.ALL  # "0123456789abcd"
DIL = 2
torch.set_num_threads(4)


def prep(m: np.ndarray) -> np.ndarray:
    if DIL:
        m = cv2.dilate(m, np.ones((DIL, DIL), np.uint8))
    x = normalize(m)
    return np.zeros((28, 28), np.float32) if x is None else x


def load_emnist(per_class: int, rng) -> tuple[np.ndarray, np.ndarray]:
    cache = E.HERE / f".emnist_{per_class}.npz"
    if cache.exists():
        z = np.load(cache)
        return z["x"], z["y"]
    imgs = read_idx(EMNIST / "emnist-byclass-train-images-idx3-ubyte.gz")
    labs = read_idx(EMNIST / "emnist-byclass-train-labels-idx1-ubyte.gz")
    src = {d: [d] for d in range(10)} | {10 + i: [36 + i, 10 + i] for i in range(4)}  # a-d: kichik + bosh harf
    xs, ys = [], []
    for c, raws in src.items():
        idx = np.nonzero(np.isin(labs, raws))[0]
        idx = rng.choice(idx, min(per_class, len(idx)), replace=False)
        for i in idx:
            m = normalize(imgs[i].T)
            if m is not None:
                xs.append(m)
                ys.append(c)
    x, y = np.stack(xs).astype(np.float32), np.array(ys, np.int64)
    np.savez_compressed(cache, x=x, y=y)
    return x, y


def train(x: np.ndarray, y: np.ndarray, w: np.ndarray, epochs: int, seed: int = 0) -> DigitNet:
    torch.manual_seed(seed)
    model = DigitNet(n_classes=len(CLASSES))
    X, Y, W = torch.from_numpy(x[:, None]), torch.from_numpy(y), torch.from_numpy(w.astype(np.float32))
    bs = 128
    steps = epochs * math.ceil(len(X) / bs)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)
    model.train()
    for _ in range(epochs):
        perm = torch.multinomial(W, len(X), replacement=True)  # og'irlikli tanlash (namunalar ko'proq ko'rinadi)
        for k in range(0, len(X), bs):
            b = perm[k : k + bs]
            loss = F.cross_entropy(model(augment(X[b])), Y[b], label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
    model.eval()
    return model


def make_clf(model: DigitNet):
    def clf(masks, role):
        if not masks:
            return []
        with torch.no_grad():
            z = model(torch.from_numpy(np.stack([prep(m) for m in masks])[:, None])).numpy()
        if role == "digit":
            z[:, 10:] = -1e9
        elif role == "letter":
            z[:, :10] = -1e9
        p = np.exp(z - z.max(1, keepdims=True))
        p /= p.sum(1, keepdims=True)
        return [(CLASSES[int(k)], float(p[i, k])) for i, k in enumerate(p.argmax(1))]

    return clf


def main() -> None:
    rng = np.random.default_rng(0)
    rows, masks = E.load_dataset()
    truth, pairs = E.load_test()
    ux = np.stack([prep(m) for m in masks])
    uy = np.array([CLASSES.index(r["label"]) for r in rows], np.int64)
    # 2 bo'lak: har belgining birinchi qatori / ikkinchi qatori
    first_row = {}
    for i, r in enumerate(rows):
        first_row.setdefault((r["page"], r["label"]), int(r["row"]))
    fold = np.array([0 if int(r["row"]) == first_row[(r["page"], r["label"])] else 1 for r in rows])

    ex, ey = load_emnist(int(sys.argv[1]) if len(sys.argv) > 1 else 3000, rng)
    print("EMNIST", ex.shape, "namunalar", ux.shape, file=sys.stderr)
    EP = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    USER_W = 25.0  # bitta namuna EMNIST rasmidan shuncha marta ko'p tanlanadi
    report = {}

    def run(name, x, y, w, epochs, eval_idx=None):
        t0 = time.time()
        m = train(x, y, w, epochs)
        clf = make_clf(m)
        return m, clf, time.time() - t0

    # A) faqat EMNIST
    mA, clfA, tA = run("A", ex, ey, np.ones(len(ey)), EP)
    report["A_emnist"] = {
        "toza_rol": E.eval_clean(clfA, rows, masks)["acc"],
        "toza_rolsiz": E.eval_clean(clfA, rows, masks, use_role=False)["acc"],
        "test": {k: v for k, v in E.eval_test(clfA, truth, pairs).items() if k != "details"},
        "sek": round(tA),
    }
    print(json.dumps(report["A_emnist"], ensure_ascii=False), file=sys.stderr)

    # B) EMNIST + namunalar: kross-validatsiya (toza namunalar uchun)
    cv_rol, cv_rolsiz, errs = [], [], []
    for f in (0, 1):
        tr = fold != f
        x = np.concatenate([ex, ux[tr]])
        y = np.concatenate([ey, uy[tr]])
        w = np.concatenate([np.ones(len(ey)), np.full(tr.sum(), USER_W)])
        _, clf, _ = run("B", x, y, w, EP)
        idx = list(np.nonzero(fold == f)[0])
        r1 = E.eval_clean(clf, rows, masks, idx=idx)
        cv_rol.append((r1["acc"], r1["n"]))
        errs += r1["errors"]
        cv_rolsiz.append((E.eval_clean(clf, rows, masks, use_role=False, idx=idx)["acc"], r1["n"]))
    wavg = lambda a: sum(x * n for x, n in a) / sum(n for _, n in a)  # noqa: E731
    # B) hamma namunalar bilan -> 3-sahifa
    x = np.concatenate([ex, ux]); y = np.concatenate([ey, uy]); w = np.concatenate([np.ones(len(ey)), np.full(len(uy), USER_W)])
    mB, clfB, tB = run("B", x, y, w, EP)
    tb = E.eval_test(clfB, truth, pairs)
    report["B_emnist_plus_namuna"] = {
        "toza_rol_cv": wavg(cv_rol), "toza_rolsiz_cv": wavg(cv_rolsiz), "cv_xatolar": errs[:10],
        "test": {k: v for k, v in tb.items() if k != "details"}, "test_details": tb["details"], "sek": round(tB),
    }
    print(json.dumps(report["B_emnist_plus_namuna"], ensure_ascii=False), file=sys.stderr)
    torch.save(mB.state_dict(), E.HERE / "model_B.pt")

    # C) faqat namunalar
    cvC = []
    for f in (0, 1):
        tr = fold != f
        _, clf, _ = run("C", ux[tr], uy[tr], np.ones(tr.sum()), 60)
        r1 = E.eval_clean(clf, rows, masks, idx=list(np.nonzero(fold == f)[0]))
        cvC.append((r1["acc"], r1["n"]))
    _, clfC, _ = run("C", ux, uy, np.ones(len(uy)), 60)
    report["C_faqat_namuna"] = {"toza_rol_cv": wavg(cvC), "test": {k: v for k, v in E.eval_test(clfC, truth, pairs).items() if k != "details"}}
    print(json.dumps(report["C_faqat_namuna"], ensure_ascii=False), file=sys.stderr)
    json.dump(report, open(E.HERE / "results.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
