import uuid
from datetime import datetime

from sqlalchemy import Column, Index, Integer, String, Float, DateTime
from geoalchemy2 import Geometry
from app.database import Base


class POI(Base):
    """OpenStreetMap Points of Interest."""
    __tablename__ = "poi"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=True)
    category = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    geom = Column(Geometry(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False)
    sensitivity_score = Column(Integer, nullable=False)

    __table_args__ = (
        Index("idx_poi_geom", geom, postgresql_using="gist"),
    )


class ActiveUser(Base):
    """Simulated active users for real‑time density calculation."""
    __tablename__ = "active_users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    geom = Column(Geometry(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False)
    last_updated = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        Index("idx_active_users_geom", geom, postgresql_using="gist"),
    )


class LocationRequest(Base):
    """API request log."""
    __tablename__ = "location_requests"

    request_id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)
    privacy_mode = Column(String, nullable=True)
