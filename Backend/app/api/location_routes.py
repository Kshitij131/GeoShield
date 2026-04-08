"""
API routes for location protection.
"""

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.ml.model_loader import get_model
from app.schemas.location_schema import LocationRequest, LocationResponse
from app.services.location_service import build_feature_vector
from app.services.privacy_engine import protect_location

logger = logging.getLogger("geoshield")

router = APIRouter()


# ── Health check ──────────────────────────────────────────────────────────────

@router.get("/health")
def health_check():
    """Confirm the server is running and the ML model is loaded."""
    try:
        model = get_model()
        model_loaded = model is not None
    except Exception:
        model_loaded = False

    return {
        "status": "ok",
        "service": "GeoShield Backend",
        "model_loaded": model_loaded,
    }


# ── Location protection ──────────────────────────────────────────────────────

@router.post("/protect-location", response_model=LocationResponse)
def protect_location_endpoint(
    req: LocationRequest,
    db: Session = Depends(get_db),
):
    """
    Receive a real location, run the full privacy pipeline,
    and return a protected location.
    """
    logger.info(
        "📍 Incoming request — lat=%.6f lon=%.6f speed=%.2f ts=%s",
        req.latitude, req.longitude, req.speed, req.timestamp,
    )

    # Parse timestamp
    try:
        normalized_timestamp = req.timestamp.strip()
        if normalized_timestamp.endswith("Z"):
            normalized_timestamp = normalized_timestamp[:-1] + "+00:00"
        ts = datetime.fromisoformat(normalized_timestamp)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Invalid timestamp format. Use ISO‑8601 (e.g. 2026-03-08T14:30:00).",
        )

    # Step 1 — Extract context features
    try:
        context = build_feature_vector(db, req.latitude, req.longitude, req.speed, ts)
    except Exception as exc:
        logger.error("Context extraction failed: %s", exc)
        raise HTTPException(status_code=500, detail="Context extraction failed.")

    logger.info(
        "🔎 Context — sensitivity=%s density=%s speed=%.2f time_of_day=%s",
        context["sensitivity"], context["density"],
        context["speed"], context["time_of_day"],
    )

    # Step 2 — Run privacy engine
    try:
        result = protect_location(
            db=db,
            latitude=req.latitude,
            longitude=req.longitude,
            features=context["features"],
        )
    except Exception as exc:
        logger.error("Privacy engine failed: %s", exc)
        raise HTTPException(status_code=500, detail="Privacy engine failed.")

    logger.info(
        "🛡️ Protected — lat=%.6f lon=%.6f  k=%d l=%d ε=%.4f",
        result["protected_latitude"], result["protected_longitude"],
        result["k"], result["l"], result["epsilon"],
    )

    return LocationResponse(
        protected_latitude=result["protected_latitude"],
        protected_longitude=result["protected_longitude"],
        k=result["k"],
        l=result["l"],
        epsilon=result["epsilon"],
        privacy_status=result["privacy_status"],
    )
