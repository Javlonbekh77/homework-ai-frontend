"""Hozirgi modellar (EMNIST'da o'qitilgan digits.onnx + letters.onnx) — sozlashsiz."""
from __future__ import annotations

import json

import cv2
import numpy as np

import evaluate as E
from app.omr.digits import normalize
import onnxruntime as ort

MODELS = E.HERE.parents[1] / "models"
_s = {n: ort.InferenceSession(str(MODELS / f"{n}.onnx"), providers=["CPUExecutionProvider"]) for n in ("digits", "letters")}


def _probs(name, batch):
    s = _s[name]
    z = s.run(None, {s.get_inputs()[0].name: batch})[0]
    z = np.exp(z - z.max(1, keepdims=True))
    return z / z.sum(1, keepdims=True)


def make_clf(dilate: int = 0):
    def prep(m):
        if dilate:
            m = cv2.dilate(m, np.ones((dilate, dilate), np.uint8))
        x = normalize(m)
        return np.zeros((28, 28), np.float32) if x is None else x

    def clf(masks, role):
        if not masks:
            return []
        b = np.stack([prep(m) for m in masks])[:, None]
        d = _probs("digits", b)[:, :10]
        d = d / d.sum(1, keepdims=True)
        l = _probs("letters", b)
        out = []
        for i in range(len(masks)):
            if role == "digit":
                k = int(d[i].argmax()); out.append((E.DIGITS[k], float(d[i, k])))
            elif role == "letter":
                k = int(l[i].argmax()); out.append((E.LETTERS[k], float(l[i, k])))
            else:
                # joy qoidasisiz: ikkala modelning eng ishonchlisi (taqqoslab bo'lmaydigan ehtimollar — bu "sodda" usul)
                kd, kl = int(d[i].argmax()), int(l[i].argmax())
                out.append((E.DIGITS[kd], float(d[i, kd])) if d[i, kd] >= l[i, kl] else (E.LETTERS[kl], float(l[i, kl])))
        return out

    return clf


if __name__ == "__main__":
    rows, masks = E.load_dataset()
    truth, pairs = E.load_test()
    for dil in (0, 2, 3):
        clf = make_clf(dil)
        c = E.eval_clean(clf, rows, masks)
        print(f"dilate={dil}: toza namunalar (joy qoidasi bilan) {c['acc']:.1%}  xatolar {c['errors']}")
    clf = make_clf(2)
    print("joy qoidasisiz:", E.eval_clean(clf, rows, masks, use_role=False)["acc"])
    r = E.eval_test(clf, truth, pairs)
    print(json.dumps({k: v for k, v in r.items() if k != "details"}, ensure_ascii=False))
    print(r["details"])
