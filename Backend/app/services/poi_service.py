"""
POI Service — find the nearest Point of Interest using PostGIS.
"""

from sqlalchemy import text
from sqlalchemy.orm import Session


def get_nearest_poi(db: Session, latitude: float, longitude: float) -> dict:
    """
    Return the nearest POI to the given coordinates.

    Uses the PostGIS  <->  operator (KNN index scan on GIST).
    Returns dict with  poi_type, sensitivity_score, distance  (metres).
    """
    result = db.execute(
        text(
            """
            SELECT
                category,
                sensitivity_score,
                ST_Distance(
                    geom::geography,
                    ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography
                ) AS distance_m
            FROM poi
            ORDER BY geom <-> ST_SetSRID(ST_Point(:lon, :lat), 4326)
            LIMIT 1
            """
        ),
        {"lat": latitude, "lon": longitude},
    ).fetchone()

    if result is None:
        # No POIs in DB — default to medium sensitivity
        return {"poi_type": "unknown", "sensitivity_score": 2, "distance": None}

    return {
        "poi_type": result[0],
        "sensitivity_score": result[1],
        "distance": round(result[2], 2),
    }
