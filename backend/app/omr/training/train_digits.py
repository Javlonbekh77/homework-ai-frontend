"""Raqam + minus CNN'ini o'qitadi va ONNX'ga eksport qiladi (faqat ishlab chiqish uchun, backend'ga kerak emas).

Ma'lumot:
  * MNIST (60 000) — haqiqiy qo'lyozma;
  * sklearn digits'ning o'qitish yarmi (proto.py dagi TRAIN_IDX) — sintetik sinov sahifalari
    shu to'plamdan chizilgani uchun; TEST_IDX yarmi modelga ko'rsatilmaydi;
  * sintetik minus belgilari (turli uzunlik, qalinlik, qiyalik, egrilik);
  * data/samples/ dagi tasdiqlangan kesmalar (agar /api/lab/omr/samples orqali to'plangan bo'lsa).
Hammasi `digits.normalize` dan o'tadi — o'qishdagi bilan aynan bir xil format.

Ishlatish (backend/ ichidan):
  pip install -r app/omr/training/requirements-train.txt
  python -m app.omr.training.train_digits --epochs 4
"""

from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.datasets import load_digits

from app.omr.digits import CLASSES, MINUS, MODEL_PATH, SIZE, normalize

ROOT = Path(__file__).resolve().parents[1]
SAMPLES_DIR = ROOT / "data" / "samples"


class DigitNet(nn.Module):
    def __init__(self, n_classes: int = len(CLASSES)):
        super().__init__()
        self.c1 = nn.Conv2d(1, 32, 3, padding=1)
        self.b1 = nn.BatchNorm2d(32)
        self.c2 = nn.Conv2d(32, 32, 3, padding=1)
        self.b2 = nn.BatchNorm2d(32)
        self.c3 = nn.Conv2d(32, 64, 3, padding=1)
        self.b3 = nn.BatchNorm2d(64)
        self.c4 = nn.Conv2d(64, 64, 3, padding=1)
        self.b4 = nn.BatchNorm2d(64)
        self.drop = nn.Dropout(0.3)
        self.fc1 = nn.Linear(64 * 7 * 7, 128)
        self.fc2 = nn.Linear(128, n_classes)

    def forward(self, x):
        x = F.relu(self.b1(self.c1(x)))
        x = F.max_pool2d(F.relu(self.b2(self.c2(x))), 2)
        x = F.relu(self.b3(self.c3(x)))
        x = F.max_pool2d(F.relu(self.b4(self.c4(x))), 2)
        x = self.drop(F.relu(self.fc1(x.flatten(1))))
        return self.fc2(x)


# ------------------------------------------------------------------ ma'lumot


def _norm_all(imgs: list[np.ndarray]) -> np.ndarray:
    out = [normalize(i) for i in imgs]
    return np.stack([o if o is not None else np.zeros((SIZE, SIZE), np.float32) for o in out])


def load_mnist(cache: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    from torchvision.datasets import MNIST

    tr, te = MNIST(cache, train=True, download=True), MNIST(cache, train=False, download=True)
    f = lambda ds: _norm_all(list(ds.data.numpy()))  # noqa: E731 — bizning normalize orqali
    return f(tr), tr.targets.numpy(), f(te), te.targets.numpy()


def sklearn_glyphs(rng: np.random.Generator, train_only: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """proto.py dagi digit_glyph kabi: 8x8 -> kattalashtirish, blur, threshold."""
    d = load_digits()
    idx = np.random.default_rng(0).permutation(len(d.images))
    use = idx[: len(idx) // 2] if train_only else idx[len(idx) // 2 :]
    xs, ys = [], []
    for _ in range(6):  # har biridan 6 ta turli o'lchamdagi nusxa
        for i in use:
            h = int(rng.integers(26, 48))
            w = int(h * rng.uniform(0.6, 0.95))
            g = cv2.resize((d.images[i] / 16 * 255).astype(np.uint8), (w, h), interpolation=cv2.INTER_CUBIC)
            g = cv2.GaussianBlur(g, (3, 3), 0)
            _, g = cv2.threshold(g, int(rng.integers(70, 120)), 255, cv2.THRESH_BINARY)
            xs.append(g)
            ys.append(int(d.target[i]))
    return _norm_all(xs), np.array(ys)


def minus_glyphs(rng: np.random.Generator, n: int) -> np.ndarray:
    xs = []
    for _ in range(n):
        h = 60
        img = np.zeros((h, 80), np.uint8)
        length = int(rng.integers(14, 60))
        x0 = int(rng.integers(2, 78 - length))
        y0 = int(rng.integers(20, 40))
        slope = rng.uniform(-0.12, 0.12)
        bend = rng.uniform(-3, 3)
        t = np.linspace(0, 1, 20)
        pts = np.stack([x0 + t * length, y0 + t * length * slope + bend * np.sin(math.pi * t)], 1)
        cv2.polylines(img, [pts.astype(np.int32)], False, 255, int(rng.integers(2, 7)), cv2.LINE_AA)
        xs.append(img)
    return _norm_all(xs)


def load_samples() -> tuple[np.ndarray, np.ndarray]:
    """Lab sahifasidan saqlangan, tasdiqlangan bitta-belgili kesmalar (png + json)."""
    xs, ys = [], []
    for meta in sorted(SAMPLES_DIR.glob("*/*.json")):
        info = json.loads(meta.read_text())
        img = cv2.imread(str(meta.with_suffix(".png")), cv2.IMREAD_GRAYSCALE)
        if img is None or info.get("label") not in CLASSES:
            continue
        v = normalize(img)
        if v is not None:
            xs.append(v)
            ys.append(CLASSES.index(info["label"]))
    if not xs:
        return np.zeros((0, SIZE, SIZE), np.float32), np.zeros(0, np.int64)
    return np.stack(xs), np.array(ys)


# ------------------------------------------------------------- augmentatsiya


def augment(x: torch.Tensor) -> torch.Tensor:
    """Tasodifiy affine (burilish, masshtab, siljish, qiyshayish) + qalinlik o'zgarishi."""
    n = x.shape[0]
    ang = (torch.rand(n) - 0.5) * math.radians(24)
    sc = 1 + (torch.rand(n) - 0.5) * 0.3
    sh = (torch.rand(n) - 0.5) * 0.4
    tx, ty = (torch.rand(n) - 0.5) * 0.2, (torch.rand(n) - 0.5) * 0.2
    cos, sin = torch.cos(ang) / sc, torch.sin(ang) / sc
    theta = torch.stack([torch.stack([cos, -sin + sh, tx], 1), torch.stack([sin, cos, ty], 1)], 1)
    grid = F.affine_grid(theta, x.shape, align_corners=False)
    x = F.grid_sample(x, grid, align_corners=False, padding_mode="zeros")
    r = torch.rand(n)
    thick = F.max_pool2d(x, 3, 1, 1)  # qalinroq
    thin = -F.max_pool2d(-x, 2, 1, 0)
    thin = F.pad(thin, (0, 1, 0, 1))  # ingichkaroq
    x = torch.where((r < 0.25).view(-1, 1, 1, 1), thick, x)
    x = torch.where((r > 0.85).view(-1, 1, 1, 1), thin, x)
    x = x + torch.randn_like(x) * 0.04 * (torch.rand(n, 1, 1, 1) < 0.5)
    return x.clamp(0, 1)


# ------------------------------------------------------------------ o'qitish


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--cache", default=str(Path.home() / ".cache" / "smartcheck-mnist"))
    ap.add_argument("--out", default=str(MODEL_PATH))
    ap.add_argument("--no-sklearn", action="store_true", help="faqat MNIST + minus (taqqoslash uchun)")
    a = ap.parse_args()
    torch.manual_seed(0)
    rng = np.random.default_rng(0)

    t0 = time.time()
    mx, my, mtx, mty = load_mnist(Path(a.cache))
    sx, sy = sklearn_glyphs(rng)
    if a.no_sklearn:
        sx, sy = sx[:0], sy[:0]
    nx = minus_glyphs(rng, 7000)
    px, py = load_samples()
    x = np.concatenate([mx, sx, nx, px])
    y = np.concatenate([my, sy, np.full(len(nx), MINUS), py]).astype(np.int64)
    # sinov to'plami: MNIST test + model ko'rmagan sklearn yarmi + yangi minuslar
    stx, sty = sklearn_glyphs(np.random.default_rng(1), train_only=False)
    ntx = minus_glyphs(np.random.default_rng(2), 1000)
    print(f"ma'lumot: o'qitish {len(x)} (MNIST {len(mx)}, sklearn {len(sx)}, minus {len(nx)}, saqlangan {len(px)}) "
          f"| {time.time() - t0:.0f}s")

    X, Y = torch.from_numpy(x).unsqueeze(1), torch.from_numpy(y)
    model = DigitNet()
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    steps = a.epochs * math.ceil(len(X) / 128)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)
    for ep in range(a.epochs):
        model.train()
        perm = torch.randperm(len(X))
        tot = 0.0
        for i in range(0, len(X), 128):
            b = perm[i : i + 128]
            loss = F.cross_entropy(model(augment(X[b])), Y[b], label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tot += loss.item() * len(b)
        print(f"epoch {ep + 1}/{a.epochs}: loss {tot / len(X):.4f} | {time.time() - t0:.0f}s")

    model.eval()

    def acc(xs, ys):
        with torch.no_grad():
            p = model(torch.from_numpy(xs).unsqueeze(1)).argmax(1).numpy()
        return (p == ys).mean()

    print(f"aniqlik: MNIST test {acc(mtx, mty):.2%} | sklearn (ko'rilmagan yarmi) {acc(stx, sty):.2%} | "
          f"minus {acc(ntx, np.full(len(ntx), MINUS)):.2%}")

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model, torch.zeros(1, 1, SIZE, SIZE), str(out), input_names=["input"], output_names=["logits"],
        dynamic_axes={"input": {0: "n"}, "logits": {0: "n"}}, opset_version=17, dynamo=False,
    )
    print(f"saqlandi: {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
