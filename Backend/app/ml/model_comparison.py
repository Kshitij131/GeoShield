"""
Model Comparison Pipeline

Compare RandomForestRegressor vs XGBoost on the same dataset,
with identical features and train/test splits.

Usage (from backend/):
    python -m app.ml.model_comparison
"""

import os
import time
from dataclasses import dataclass
from typing import Dict, List

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.multioutput import MultiOutputRegressor

from app.ml.train_model import FEATURE_COLS, TARGET_COLS, load_data, train

try:
    from xgboost import XGBRegressor
except ImportError as exc:  # pragma: no cover - optional dependency
    XGBRegressor = None
    _XGBOOST_IMPORT_ERROR = exc


ML_DIR = os.path.dirname(__file__)
RESULTS_CSV = os.path.join(ML_DIR, "model_comparison_results.csv")


@dataclass
class ModelResults:
    name: str
    train_time_sec: float
    predict_time_sec: float
    metrics: Dict[str, Dict[str, float]]


def train_xgboost(train_df: pd.DataFrame):
    """Train a multi-output XGBoost regressor and return it."""
    if XGBRegressor is None:
        raise ImportError(
            "xgboost is required for the comparison. "
            "Install it with: pip install xgboost"
        ) from _XGBOOST_IMPORT_ERROR

    X_train = train_df[FEATURE_COLS]
    y_train = train_df[TARGET_COLS]

    base_model = XGBRegressor(
        n_estimators=300,
        max_depth=8,
        learning_rate=0.05,
        subsample=0.9,
        colsample_bytree=0.9,
        objective="reg:squarederror",
        random_state=42,
        n_jobs=-1,
    )

    model = MultiOutputRegressor(base_model)
    model.fit(X_train, y_train)
    return model


def evaluate_regression(model, test_df: pd.DataFrame) -> Dict[str, Dict[str, float]]:
    """Compute MAE, RMSE, and R2 for each target column."""
    X_test = test_df[FEATURE_COLS]
    y_test = test_df[TARGET_COLS]
    y_pred = model.predict(X_test)

    metrics: Dict[str, Dict[str, float]] = {}
    for i, col in enumerate(TARGET_COLS):
        mae = mean_absolute_error(y_test[col], y_pred[:, i])
        rmse = np.sqrt(mean_squared_error(y_test[col], y_pred[:, i]))
        r2 = r2_score(y_test[col], y_pred[:, i])
        metrics[col] = {"mae": mae, "rmse": rmse, "r2": r2}

    return metrics


def time_call(fn, *args, **kwargs):
    """Measure runtime for a callable."""
    start = time.perf_counter()
    result = fn(*args, **kwargs)
    elapsed = time.perf_counter() - start
    return result, elapsed


def run_comparison(train_df: pd.DataFrame, test_df: pd.DataFrame) -> List[ModelResults]:
    """Train and evaluate both models with identical data and splits."""
    rf_model, rf_train_time = time_call(train, train_df)
    rf_metrics, rf_pred_time = time_call(evaluate_regression, rf_model, test_df)

    xgb_model, xgb_train_time = time_call(train_xgboost, train_df)
    xgb_metrics, xgb_pred_time = time_call(evaluate_regression, xgb_model, test_df)

    return [
        ModelResults(
            name="RandomForestRegressor",
            train_time_sec=rf_train_time,
            predict_time_sec=rf_pred_time,
            metrics=rf_metrics,
        ),
        ModelResults(
            name="XGBoostRegressor",
            train_time_sec=xgb_train_time,
            predict_time_sec=xgb_pred_time,
            metrics=xgb_metrics,
        ),
    ]


def results_to_dataframe(results: List[ModelResults]) -> pd.DataFrame:
    """Convert model results into a tidy DataFrame for CSV export."""
    rows = []
    for result in results:
        for target, metrics in result.metrics.items():
            rows.append(
                {
                    "model": result.name,
                    "target": target,
                    "mae": metrics["mae"],
                    "rmse": metrics["rmse"],
                    "r2": metrics["r2"],
                    "train_time_sec": result.train_time_sec,
                    "predict_time_sec": result.predict_time_sec,
                }
            )

    return pd.DataFrame(rows)


def export_results_csv(results_df: pd.DataFrame, output_path: str = RESULTS_CSV) -> str:
    """Write the comparison results to CSV."""
    results_df.to_csv(output_path, index=False)
    return output_path


def print_summary(results: List[ModelResults]) -> None:
    """Print a compact summary to stdout."""
    print("\nModel Comparison Results")
    print("------------------------")
    for result in results:
        print(f"\n{result.name}")
        print(f"  Train time  : {result.train_time_sec:.4f}s")
        print(f"  Predict time: {result.predict_time_sec:.4f}s")
        for target, metrics in result.metrics.items():
            print(
                f"  {target:>8s}  MAE: {metrics['mae']:.4f}  "
                f"RMSE: {metrics['rmse']:.4f}  R2: {metrics['r2']:.4f}"
            )


def main():
    print("Loading datasets...")
    train_df, test_df = load_data()
    print(f"  Training rows: {len(train_df)}")
    print(f"  Testing rows : {len(test_df)}")

    results = run_comparison(train_df, test_df)
    print_summary(results)

    results_df = results_to_dataframe(results)
    output_path = export_results_csv(results_df)
    print(f"\nCSV results saved to: {output_path}")


if __name__ == "__main__":
    import sys

    sys.path.insert(0, os.path.join(ML_DIR, "..", ".."))
    main()
