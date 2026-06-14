"""
Pydantic schemas for location API requests and responses.
"""

from pydantic import BaseModel, Field


class LocationRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90, description="User latitude")
    longitude: float = Field(..., ge=-180, le=180, description="User longitude")
    speed: float = Field(..., ge=0, description="Speed in m/s")
    timestamp: str = Field(..., description="ISO‑8601 timestamp string")


class PrivacyProfileResponse(BaseModel):
    zone_center_lat: float
    zone_center_lng: float
    zone_radius_meters: int
    epsilon: float
    k: int
    l: int
    privacy_status: str
