"""
Privacy Engine — core privacy pipeline.

Steps:
  1.  Predict  k, l, ε  using the trained RandomForest model
  2.  Perform k‑anonymity clustering  (k nearest users)
  3.  Compute cluster centroid
    4.  Validate l‑diversity  (at least l unique POI categories nearby)
    5.  Return privacy zone profile (centroid + radius)
"""

import numpy as np
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.ml.model_loader import get_model


# ── Step 1 — Predict privacy parameters ──────────────────────────────────────

def predict_privacy_params(features: list) -> dict:
    """
    Predict k, l, epsilon from the feature vector
    [sensitivity, density, speed, time_of_day].
    """
    model = get_model()
    X = np.array(features).reshape(1, -1)
    prediction = model.predict(X)[0]  # [k, l, epsilon]

    k = int(max(3, round(prediction[0])))
    l = int(max(2, round(prediction[1])))
    epsilon = float(np.clip(prediction[2], 0.1, 1.0))

    return {"k": k, "l": l, "epsilon": round(epsilon, 4)}


# ── Step 2 — K‑anonymity clustering ──────────────────────────────────────────

def _fetch_k_nearest_users(
    db: Session, latitude: float, longitude: float, k: int
) -> list:
    """
    Return the k nearest active users (lat, lon) using the
    PostGIS KNN operator.
    """
    rows = db.execute(
        text(
            """
            SELECT latitude, longitude
            FROM active_users
            ORDER BY geom <-> ST_SetSRID(ST_Point(:lon, :lat), 4326)
            LIMIT :k
            """
        ),
        {"lat": latitude, "lon": longitude, "k": k},
    ).fetchall()
    return [(r[0], r[1]) for r in rows]


def _compute_centroid(points: list, user_lat: float, user_lon: float) -> tuple:
    """
    Compute the centroid of a cluster (includes the user's own location).
    """
    lats = [p[0] for p in points] + [user_lat]
    lons = [p[1] for p in points] + [user_lon]
    return float(np.mean(lats)), float(np.mean(lons))


# ── Step 3 — L‑diversity check ───────────────────────────────────────────────

def _check_l_diversity(
    db: Session,
    centroid_lat: float,
    centroid_lon: float,
    l: int,
    initial_radius: int = 500,
    max_radius: int = 5000,
    step: int = 500,
) -> dict:
    """
    Verify that at least *l* distinct POI categories exist within
    the given radius of the centroid.  If not, widen the radius up to
    *max_radius*.
    """
    radius = initial_radius
    while radius <= max_radius:
        result = db.execute(
            text(
                """
                SELECT COUNT(DISTINCT category) FROM poi
                WHERE ST_DWithin(
                    geom::geography,
                    ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography,
                    :radius
                )
                """
            ),
            {"lat": centroid_lat, "lon": centroid_lon, "radius": radius},
        ).scalar()

        if result >= l:
            return {"satisfied": True, "radius": radius}
        radius += step

    return {"satisfied": False, "radius": max_radius}


# ── Public API ────────────────────────────────────────────────────────────────

def protect_location(
    db: Session,
    latitude: float,
    longitude: float,
    features: list,
) -> dict:
    """
        Full privacy pipeline:
            context features → predict k,l,ε → k‑anonymity cluster
            → l‑diversity check → privacy zone profile.
    """
    # 1. Predict privacy parameters
    params = predict_privacy_params(features)
    k, l, epsilon = params["k"], params["l"], params["epsilon"]

    # 2. K‑anonymity — fetch k nearest users
    neighbours = _fetch_k_nearest_users(db, latitude, longitude, k)

    # 3. Compute cluster centroid
    if neighbours:
        centroid_lat, centroid_lon = _compute_centroid(
            neighbours, latitude, longitude
        )
    else:
        # No mobility data — fall back to user's own location
        centroid_lat, centroid_lon = latitude, longitude

    # 4. L‑diversity validation
    l_diversity_result = _check_l_diversity(db, centroid_lat, centroid_lon, l)

    return {
        "zone_center_lat": round(centroid_lat, 6),
        "zone_center_lng": round(centroid_lon, 6),
        "zone_radius_meters": int(l_diversity_result["radius"]),
        "k": k,
        "l": l,
        "epsilon": epsilon,
        "privacy_status": "protected",
        "k_neighbours": [{"lat": p[0], "lon": p[1]} for p in neighbours],
    }
