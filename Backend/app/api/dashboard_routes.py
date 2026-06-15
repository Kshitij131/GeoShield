"""
Dashboard API routes — exposes the full privacy pipeline state
to the Streamlit admin dashboard.

Unlike /protect-location (which returns only the zone profile),
this endpoint additionally returns:
  • The k nearest active_user coordinates (for cluster visualisation)
  • The Laplace-noised protected coordinate (geo-indistinguishability)
  • The full context features used by the ML model
  • The haversine distance between real → protected
"""

import math
import logging
from datetime import datetime

import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import List, Optional
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.location_schema import LocationRequest
from app.services.location_service import build_feature_vector
from app.services.privacy_engine import (
    predict_privacy_params,
    _fetch_k_nearest_users,
    _compute_centroid,
    _check_l_diversity,
)
from app.state import live_monitor_queue

logger = logging.getLogger("geoshield")

router = APIRouter(prefix="/api", tags=["dashboard"])


# ── Response schemas ─────────────────────────────────────────────────────────

class NeighbourPoint(BaseModel):
    lat: float
    lon: float


class ContextInfo(BaseModel):
    sensitivity: int
    density: int
    speed: float
    time_of_day: int
    poi_type: str
    poi_distance: Optional[float] = None
    density_count: int


class DashboardStateResponse(BaseModel):
    """Everything the admin dashboard needs to visualise a single request."""
    # Echo of the incoming real location
    real_lat: float
    real_lon: float
    # Laplace-noised protected location
    protected_lat: float
    protected_lon: float
    # ML-predicted privacy parameters
    k: int
    l: int
    epsilon: float
    # Privacy zone (centroid of the k-anonymity cluster)
    zone_center_lat: float
    zone_center_lng: float
    zone_radius_meters: int
    # The k nearest active users that formed the cluster
    k_neighbours: List[NeighbourPoint]
    # Context features fed into the ML model
    context: ContextInfo
    # Displacement distance in metres (real → protected)
    noise_distance_meters: float
    privacy_status: str = "protected"


# ── Geo-indistinguishability: Laplace noise on a sphere ──────────────────────

EARTH_RADIUS_M = 6_371_000.0


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points in metres."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return EARTH_RADIUS_M * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _apply_laplace_noise(lat: float, lon: float, epsilon: float) -> tuple:
    """
    Apply geo-indistinguishable Laplace noise (planar approximation).

    Algorithm:
      1. Sample distance  r ~ Laplace(0, 1/ε)  — take absolute value
      2. Sample angle     θ ~ Uniform(0, 2π)
      3. Convert (r, θ) polar offset to (Δlat, Δlon) in degrees.

    The scale 1/ε is in degrees; ~0.00001° ≈ 1.11 m at the equator,
    so typical ε values (0.1–1.0) produce offsets of 1–10 degrees
    which is way too large.  Instead we work in *metres* and convert:
      scale_m = 100 / ε   (tune: ε=0.1 → 1000 m, ε=1.0 → 100 m)
    """
    scale_m = 100.0 / max(epsilon, 0.01)          # metres
    r = abs(np.random.laplace(0, scale_m))         # distance in metres
    theta = np.random.uniform(0, 2 * math.pi)      # angle

    # Convert metres → degree offsets
    delta_lat = (r * math.cos(theta)) / 111_320.0
    delta_lon = (r * math.sin(theta)) / (111_320.0 * math.cos(math.radians(lat)) + 1e-9)

    return lat + delta_lat, lon + delta_lon


# ── Live Monitor Endpoint ────────────────────────────────────────────────────

@router.get("/live-monitor")
def get_live_monitor():
    """
    Return the last ≤10 privacy pipeline results from the in-memory queue.
    Polled by the Streamlit admin dashboard every 3 seconds.
    """
    return list(live_monitor_queue)


# ── Dashboard State Endpoint ─────────────────────────────────────────────────

@router.post("/dashboard-state", response_model=DashboardStateResponse)
def dashboard_state(
    req: LocationRequest,
    db: Session = Depends(get_db),
):
    """
    Full privacy pipeline with extended output for the admin dashboard.
    """
    logger.info(
        "📊 Dashboard request — lat=%.6f lon=%.6f speed=%.2f",
        req.latitude, req.longitude, req.speed,
    )

    # Parse timestamp
    try:
        normalized = req.timestamp.strip()
        if normalized.endswith("Z"):
            normalized = normalized[:-1] + "+00:00"
        ts = datetime.fromisoformat(normalized)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid timestamp format.")

    # 1. Build context features
    try:
        context = build_feature_vector(db, req.latitude, req.longitude, req.speed, ts)
    except Exception as exc:
        logger.error("Context extraction failed: %s", exc)
        raise HTTPException(status_code=500, detail="Context extraction failed.")

    # 2. Predict privacy parameters
    params = predict_privacy_params(context["features"])
    k, l, epsilon = params["k"], params["l"], params["epsilon"]

    # 3. Fetch k nearest active users (the cluster)
    neighbours = _fetch_k_nearest_users(db, req.latitude, req.longitude, k)

    # 4. Compute cluster centroid
    if neighbours:
        centroid_lat, centroid_lon = _compute_centroid(
            neighbours, req.latitude, req.longitude
        )
    else:
        centroid_lat, centroid_lon = req.latitude, req.longitude

    # 5. L-diversity validation (determines zone radius)
    l_result = _check_l_diversity(db, centroid_lat, centroid_lon, l)

    # 6. Apply Laplace noise to the centroid → protected location
    protected_lat, protected_lon = _apply_laplace_noise(
        centroid_lat, centroid_lon, epsilon
    )

    # 7. Compute displacement distance
    noise_dist = _haversine_meters(
        req.latitude, req.longitude, protected_lat, protected_lon
    )

    return DashboardStateResponse(
        real_lat=req.latitude,
        real_lon=req.longitude,
        protected_lat=round(protected_lat, 6),
        protected_lon=round(protected_lon, 6),
        k=k,
        l=l,
        epsilon=epsilon,
        zone_center_lat=round(centroid_lat, 6),
        zone_center_lng=round(centroid_lon, 6),
        zone_radius_meters=int(l_result["radius"]),
        k_neighbours=[NeighbourPoint(lat=p[0], lon=p[1]) for p in neighbours],
        context=ContextInfo(
            sensitivity=context["sensitivity"],
            density=context["density"],
            speed=context["speed"],
            time_of_day=context["time_of_day"],
            poi_type=context["poi_type"],
            poi_distance=context["poi_distance"],
            density_count=context["density_count"],
        ),
        noise_distance_meters=round(noise_dist, 2),
    )
