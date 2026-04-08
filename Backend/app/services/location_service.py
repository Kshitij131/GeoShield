"""
Location Service — assemble a feature vector for the ML model.
"""

from datetime import datetime
from sqlalchemy.orm import Session

from app.services.poi_service import get_nearest_poi
from app.services.density_service import get_density


def build_feature_vector(
    db: Session,
    latitude: float,
    longitude: float,
    speed: float,
    timestamp: datetime,
) -> dict:
    """
    Combine POI sensitivity, density, speed and time‑of‑day
    into the feature vector expected by the trained model.

    Returns dict with individual components plus the list
    [sensitivity, density, speed, time_of_day].
    """
    poi_info = get_nearest_poi(db, latitude, longitude)
    density_info = get_density(db, latitude, longitude)

    hour = timestamp.hour
    time_of_day = 0 if 6 <= hour < 20 else 1   # 0=Day, 1=Night

    features = [
        poi_info["sensitivity_score"],
        density_info["density_level"],
        speed,
        time_of_day,
    ]

    return {
        "features": features,
        "sensitivity": poi_info["sensitivity_score"],
        "density": density_info["density_level"],
        "speed": speed,
        "time_of_day": time_of_day,
        "poi_type": poi_info["poi_type"],
        "poi_distance": poi_info["distance"],
        "density_count": density_info["count"],
    }
