"""a/b/c/d harf CNN'ini EMNIST'da o'qitib, models/letters.onnx ga eksport qiladi.

EMNIST (NIST Special Database 19 dan) - 3 600 dan ortiq odam yozgan qo'lyozma harflar va raqamlar,
ochiq to'plam. "byclass" bo'limida kichik va bosh harflar alohida sinf. Bu yerda a, b, c, d
(kichik + bosh harflar, chunki o'quvchi bosh harf bilan ham yozishi mumkin) olinadi.

Fayllar (idx gz) HuggingFace'dan: datasets/Royc30ne/emnist-byclass
  emnist-byclass-{train,test}-{images-idx3,labels-idx1}-ubyte.gz  ->  --emnist papkasiga

Ishlatish (backend/ ichidan):
  python -m app.omr.training.train_letters --emnist ~/emnist --epochs 6
"""

from __future__ import annotations

import argparse
import gzip
import math
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from app.omr.digits import SIZE, normalize
from app.omr.letters import LETTERS, MODEL_PATH
from app.omr.training.train_digits import DigitNet, augment

# byclass xaritasi: 0-9 raqamlar, 10-35 A-Z, 36-61 a-z
CLASS_OF = {36 + i: i for i in range(4)} | {10 + i: i for i in range(4)}
LOWER = set(range(36, 40))


def read_idx(path: Path) -> np.ndarray:
    with gzip.open(path, "rb") as f:
        data = f.read()
    ndim = data[3]
    dims = [int.from_bytes(data[4 + 4 * i : 8 + 4 * i], "big") for i in range(ndim)]
    return np.frombuffer(data, np.uint8, offset=4 + 4 * ndim).reshape(dims)


def load(folder: Path, split: str, per_class: int, rng: np.random.Generator):
    imgs = read_idx(folder / f"emnist-byclass-{split}-images-idx3-ubyte.gz")
    labs = read_idx(folder / f"emnist-byclass-{split}-labels-idx1-ubyte.gz")
    xs, ys, lower = [], [], []
    for raw in sorted(CLASS_OF):
        idx = np.nonzero(labs == raw)[0]
        if len(idx) > per_class:
            idx = rng.choice(idx, per_class, replace=False)
        for i in idx:
            m = normalize(imgs[i].T)  # EMNIST rasmlari transpozitsiyalangan saqlangan
            if m is not None:
                xs.append(m)
                ys.append(CLASS_OF[raw])
                lower.append(raw in LOWER)
    return np.stack(xs), np.array(ys, np.int64), np.array(lower)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--emnist", type=Path, required=True)
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--per-class", type=int, default=12000)
    ap.add_argument("--out", default=str(MODEL_PATH))
    a = ap.parse_args()
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    t0 = time.time()
    x, y, _ = load(a.emnist, "train", a.per_class, rng)
    tx, ty, tlow = load(a.emnist, "test", 100000, rng)
    print(f"ma'lumot: o'qitish {len(x)} {np.bincount(y).tolist()} | sinov {len(tx)} | {time.time() - t0:.0f}s")

    X, Y = torch.from_numpy(x).unsqueeze(1), torch.from_numpy(y)
    weights = torch.tensor(len(y) / (4 * np.bincount(y)), dtype=torch.float32)  # sinflar muvozanati
    model = DigitNet(n_classes=len(LETTERS))
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    steps = a.epochs * math.ceil(len(X) / 128)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)
    for ep in range(a.epochs):
        model.train()
        perm = torch.randperm(len(X))
        tot = 0.0
        for i in range(0, len(X), 128):
            b = perm[i : i + 128]
            loss = F.cross_entropy(model(augment(X[b])), Y[b], weight=weights, label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tot += loss.item() * len(b)
        print(f"epoch {ep + 1}/{a.epochs}: loss {tot / len(X):.4f} | {time.time() - t0:.0f}s")

    model.eval()
    with torch.no_grad():
        p = torch.cat([model(torch.from_numpy(tx[i : i + 2048]).unsqueeze(1)).argmax(1) for i in range(0, len(tx), 2048)]).numpy()
    ok = p == ty
    per = {LETTERS[c]: f"{ok[(ty == c) & tlow].mean():.1%}" for c in range(4)}
    print(f"aniqlik (EMNIST test, model ko'rmagan): hammasi {ok.mean():.2%} | kichik harflar {ok[tlow].mean():.2%} {per}")

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model, torch.zeros(1, 1, SIZE, SIZE), str(out), input_names=["input"], output_names=["logits"],
        dynamic_axes={"input": {0: "n"}, "logits": {0: "n"}}, opset_version=17, dynamo=False,
    )
    print(f"saqlandi: {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
