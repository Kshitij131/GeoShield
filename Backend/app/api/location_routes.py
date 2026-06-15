"""
API routes for location protection.
"""

import uuid
import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.ml.model_loader import get_model
from app.schemas.location_schema import LocationRequest, PrivacyProfileResponse
from app.services.location_service import build_feature_vector
from app.services.privacy_engine import protect_location
from app.state import live_monitor_queue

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

@router.post("/protect-location", response_model=PrivacyProfileResponse)
def protect_location_endpoint(
    req: LocationRequest,
    db: Session = Depends(get_db),
):
    """
    Receive a real location, run the full privacy pipeline,
    and return a privacy profile (zone + epsilon).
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
        "🛡️ Zone — center=(%.6f, %.6f) radius=%dm  k=%d l=%d ε=%.4f",
        result["zone_center_lat"], result["zone_center_lng"],
        result["zone_radius_meters"],
        result["k"], result["l"], result["epsilon"],
    )

    response = PrivacyProfileResponse(
        zone_center_lat=result["zone_center_lat"],
        zone_center_lng=result["zone_center_lng"],
        zone_radius_meters=result["zone_radius_meters"],
        k=result["k"],
        l=result["l"],
        epsilon=result["epsilon"],
        privacy_status=result["privacy_status"],
    )

    # ── Append to ephemeral live-monitor queue ────────────────────────
    log_entry = {
        "request_id": str(uuid.uuid4()),
        "timestamp": ts.isoformat(),
        "real_lat": req.latitude,
        "real_lon": req.longitude,
        "protected_lat": response.zone_center_lat,
        "protected_lon": response.zone_center_lng,
        "zone_radius_meters": response.zone_radius_meters,
        "epsilon": response.epsilon,
        "k": response.k,
        "l": response.l,
        "privacy_status": response.privacy_status,
        "k_neighbours": result.get("k_neighbours", []),
    }
    live_monitor_queue.append(log_entry)

    return response
