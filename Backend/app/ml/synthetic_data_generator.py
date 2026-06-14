"""
Phase 3 — Synthetic Dataset Generator

Generates two CSVs with identical schema for ML training and testing:
  • synthetic_training_data.csv   (2 000+ rows, seed=42)
  • testing_dataset.csv           (2 000+ rows, seed=123)

Features:
    sensitivity   1=Low  2=Medium  3=High
    density       1=Low  2=Medium  3=High
    speed         0–30 m/s  (continuous)
    time_of_day   0=Day  1=Night

Targets:
    k, l, epsilon

Usage (from backend/):
    python -m app.ml.synthetic_data_generator
    python -m app.ml.synthetic_data_generator --train-rows 100000 --test-rows 20000
"""

import os
import numpy as np
import pandas as pd

OUTPUT_DIR = os.path.dirname(__file__)

# ── Rule‑based privacy label mapping ──────────────────────────────────────────
# Key: (sensitivity, density) → base (k, l, epsilon)
RULES = {
    # High sensitivity
    (3, 1): (15, 7, 0.20),   # High sens + Low dens
    (3, 2): (12, 6, 0.30),   # High sens + Med dens
    (3, 3): (10, 5, 0.40),   # High sens + High dens

    # Medium sensitivity
    (2, 1): (10, 5, 0.40),   # Med sens + Low dens
    (2, 2): (8,  4, 0.50),   # Med sens + Med dens
    (2, 3): (6,  3, 0.70),   # Med sens + High dens

    # Low sensitivity
    (1, 1): (7,  4, 0.60),   # Low sens + Low dens
    (1, 2): (6,  3, 0.80),   # Low sens + Med dens
    (1, 3): (5,  3, 1.00),   # Low sens + High dens
}

# Night‑time adjustments:  k += 2,  l += 1,  epsilon *= 0.8  (more privacy)
NIGHT_K_BOOST = 2
NIGHT_L_BOOST = 1
NIGHT_EPS_FACTOR = 0.8

# Speed adjustments:  higher speed → slightly more k (mobile user harder to re-identify)
SPEED_K_SCALE = 0.1  # per m/s extra k fraction


def _generate_dataset(n_rows: int, rng: np.random.Generator) -> pd.DataFrame:
    """Generate a single synthetic dataset of *n_rows* rows."""

    # Balanced generation: equal weight for each (sens, dens) combo
    combos = list(RULES.keys())
    n_combos = len(combos)
    rows_per_combo = n_rows // n_combos
    remainder = n_rows - rows_per_combo * n_combos

    sensitivities = []
    densities = []
    for i, (s, d) in enumerate(combos):
        count = rows_per_combo + (1 if i < remainder else 0)
        sensitivities.extend([s] * count)
        densities.extend([d] * count)

    sensitivities = np.array(sensitivities)
    densities = np.array(densities)

    # Shuffle so rows aren't grouped
    order = rng.permutation(n_rows)
    sensitivities = sensitivities[order]
    densities = densities[order]

    # Random continuous features
    speeds = rng.uniform(0, 30, size=n_rows).round(2)
    time_of_day = rng.choice([0, 1], size=n_rows)  # balanced day/night

    # Build targets row‑by‑row with small noise
    k_arr = np.empty(n_rows)
    l_arr = np.empty(n_rows)
    eps_arr = np.empty(n_rows)

    for i in range(n_rows):
        base_k, base_l, base_eps = RULES[(sensitivities[i], densities[i])]

        # Speed adjustment
        k_val = base_k + speeds[i] * SPEED_K_SCALE
        l_val = float(base_l)
        eps_val = base_eps

        # Night boost
        if time_of_day[i] == 1:
            k_val += NIGHT_K_BOOST
            l_val += NIGHT_L_BOOST
            eps_val *= NIGHT_EPS_FACTOR

        # Small random noise (keeps data non‑deterministic)
        k_val += rng.normal(0, 0.5)
        l_val += rng.normal(0, 0.3)
        eps_val += rng.normal(0, 0.02)

        # Clamp to valid ranges
        k_arr[i] = round(max(2, k_val), 2)
        l_arr[i] = round(max(1, l_val), 2)
        eps_arr[i] = round(max(0.05, eps_val), 4)

    df = pd.DataFrame({
        "sensitivity":  sensitivities.astype(int),
        "density":      densities.astype(int),
        "speed":        speeds,
        "time_of_day":  time_of_day.astype(int),
        "k":            k_arr,
        "l":            l_arr,
        "epsilon":      eps_arr,
    })
    return df


def generate_datasets(
    n_train: int = 2200,
    n_test: int = 2200,
    train_seed: int = 42,
    test_seed: int = 123,
):
    """Generate and save training + testing CSVs."""

    train_df = _generate_dataset(n_train, np.random.default_rng(train_seed))
    test_df = _generate_dataset(n_test, np.random.default_rng(test_seed))

    train_path = os.path.join(OUTPUT_DIR, "synthetic_training_data.csv")
    test_path = os.path.join(OUTPUT_DIR, "testing_dataset.csv")

    train_df.to_csv(train_path, index=False)
    test_df.to_csv(test_path, index=False)

    print(f"📊 Training dataset : {len(train_df)} rows → {train_path}")
    print(f"📊 Testing dataset  : {len(test_df)} rows → {test_path}")

    return train_df, test_df


# ── CLI ───────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import argparse
    import sys, os as _os

    sys.path.insert(0, _os.path.join(_os.path.dirname(__file__), "..", ".."))

    parser = argparse.ArgumentParser(
        description="Generate synthetic datasets for model training/testing.",
    )
    parser.add_argument("--train-rows", type=int, default=2200)
    parser.add_argument("--test-rows", type=int, default=2200)
    parser.add_argument("--train-seed", type=int, default=42)
    parser.add_argument("--test-seed", type=int, default=123)
    args = parser.parse_args()

    train_df, test_df = generate_datasets(
        n_train=args.train_rows,
        n_test=args.test_rows,
        train_seed=args.train_seed,
        test_seed=args.test_seed,
    )

    print("\n── Training Dataset Schema ──")
    print(train_df.dtypes.to_string())
    print(f"\nRows: {len(train_df)}")
    print("\nSample rows:")
    print(train_df.head(10).to_string(index=False))

    print("\n── Testing Dataset Schema ──")
    print(test_df.dtypes.to_string())
    print(f"\nRows: {len(test_df)}")
    print("\nSample rows:")
    print(test_df.head(10).to_string(index=False))
