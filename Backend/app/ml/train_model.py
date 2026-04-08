"""
Phase 4 — Model Training Pipeline

Train a RandomForestRegressor (multi‑output) on the synthetic dataset
to predict privacy parameters  k, l, epsilon  from context features.

Usage (from backend/):
    python -m app.ml.train_model
"""

import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ML_DIR = os.path.dirname(__file__)
TRAIN_CSV = os.path.join(ML_DIR, "synthetic_training_data.csv")
TEST_CSV = os.path.join(ML_DIR, "testing_dataset.csv")
MODEL_PATH = os.path.join(ML_DIR, "model.pkl")

FEATURE_COLS = ["sensitivity", "density", "speed", "time_of_day"]
TARGET_COLS = ["k", "l", "epsilon"]


def load_data():
    """Load training and testing CSVs."""
    train_df = pd.read_csv(TRAIN_CSV)
    test_df = pd.read_csv(TEST_CSV)
    return train_df, test_df


def train(train_df: pd.DataFrame):
    """Train a multi‑output RandomForestRegressor and return it."""
    X_train = train_df[FEATURE_COLS]
    y_train = train_df[TARGET_COLS]

    model = RandomForestRegressor(
        n_estimators=150,
        max_depth=12,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    return model


def evaluate(model, test_df: pd.DataFrame):
    """Evaluate the model on the test set and print metrics."""
    X_test = test_df[FEATURE_COLS]
    y_test = test_df[TARGET_COLS]
    y_pred = model.predict(X_test)

    print("\nModel Evaluation Results")
    print("------------------------")

    for i, col in enumerate(TARGET_COLS):
        mae = mean_absolute_error(y_test[col], y_pred[:, i])
        rmse = np.sqrt(mean_squared_error(y_test[col], y_pred[:, i]))
        r2 = r2_score(y_test[col], y_pred[:, i])
        print(f"{col:>8s}  MAE: {mae:.4f}   RMSE: {rmse:.4f}   R²: {r2:.4f}")


def save_model(model):
    """Persist the trained model to disk."""
    joblib.dump(model, MODEL_PATH)
    print(f"\n💾 Model saved → {MODEL_PATH}")


def main():
    print("📂 Loading datasets …")
    train_df, test_df = load_data()
    print(f"   Training rows : {len(train_df)}")
    print(f"   Testing rows  : {len(test_df)}")

    print("\n🏋️ Training RandomForestRegressor …")
    model = train(train_df)

    evaluate(model, test_df)
    save_model(model)


if __name__ == "__main__":
    import sys
    sys.path.insert(0, os.path.join(ML_DIR, "..", ".."))
    main()
