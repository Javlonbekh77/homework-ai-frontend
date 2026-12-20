import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import SETTINGS  # noqa: E402

MODELS_READY = (SETTINGS.models_dir / "classical_svm.pkl").exists() and (SETTINGS.models_dir / "template_bank.npz").exists()
needs_models = pytest.mark.skipif(not MODELS_READY, reason="modellar yo'q: scripts/build_template_bank.py va train_classifier.py")
