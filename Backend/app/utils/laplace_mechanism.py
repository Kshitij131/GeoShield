"""
Laplace Mechanism — differential privacy noise for coordinates.
"""

import numpy as np


def add_laplace_noise(value: float, epsilon: float, sensitivity: float = 1.0) -> float:
    """
    Apply the Laplace mechanism:  L' = L + Lap(Δf / ε)

    Parameters
    ----------
    value       : original coordinate (latitude or longitude)
    epsilon     : privacy budget (predicted by the model)
    sensitivity : query sensitivity Δf  (default 1.0)

    Returns
    -------
    Noised value.
    """
    scale = sensitivity / epsilon
    noise = np.random.laplace(loc=0.0, scale=scale)
    # Convert noise from "abstract" units to approximate degrees.
    # 1 degree ≈ 111 320 m at the equator.  We map the noise so
    # that scale=1 ≈ ~9 m of displacement (0.00008° ≈ 9 m).
    degree_noise = noise * 0.00008
    return value + degree_noise
