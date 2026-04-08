"""
Model Loader — load the trained RandomForest model once at startup.
"""

import os
import joblib

ML_DIR = os.path.dirname(__file__)
MODEL_PATH = os.path.join(ML_DIR, "model.pkl")

_model = None


def load_model():
    """Load the trained model from disk (cached after first call)."""
    global _model
    if _model is None:
        if not os.path.isfile(MODEL_PATH):
            raise FileNotFoundError(
                f"Trained model not found at {MODEL_PATH}. "
                "Run  python -m app.ml.train_model  first."
            )
        _model = joblib.load(MODEL_PATH)
        print(f"✅ Model loaded from {MODEL_PATH}")
    return _model


def get_model():
    """Return the already‑loaded model instance."""
    if _model is None:
        return load_model()
    return _model
