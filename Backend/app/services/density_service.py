"""
Density Service — estimate nearby user density using PostGIS.
"""

from sqlalchemy import text
from sqlalchemy.orm import Session

RADIUS_METRES = 500  # search radius


def get_density(db: Session, latitude: float, longitude: float) -> dict:
    """
    Count simulated active users within RADIUS_METRES of the given point
    and return a density category.

    Returns dict with  count  and  density_level  (1=Low, 2=Medium, 3=High).
    """
    result = db.execute(
        text(
            """
            SELECT COUNT(*) FROM active_users
            WHERE ST_DWithin(
                geom::geography,
                ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography,
                :radius
            )
            """
        ),
        {"lat": latitude, "lon": longitude, "radius": RADIUS_METRES},
    ).scalar()

    count = result or 0

    if count <= 5:
        density_level = 1   # Low
    elif count <= 20:
        density_level = 2   # Medium
    else:
        density_level = 3   # High

    return {"count": count, "density_level": density_level}
