"""
Seed the `poi` table with OpenStreetMap POIs for Bangalore, Karnataka (India)
using the Overpass API.
"""

import time
import requests
from sqlalchemy import text
from app.database import SessionLocal

# ── Bangalore bounding box (South, West, North, East) ────────────────────────
BBOX = "12.85,77.45,13.15,77.75"

# ── OSM tag → GeoShield category mapping ──────────────────────────────────────
# Each entry:  (OSM key, OSM value, GeoShield category, sensitivity_score)
TAG_MAP = [
    ("amenity", "hospital",   "hospital",   3),
    ("amenity", "clinic",     "hospital",   3),
    ("amenity", "bank",       "bank",       3),
    ("amenity", "school",     "school",     2),
    ("amenity", "college",    "school",     2),
    ("amenity", "university", "school",     2),
    ("amenity", "restaurant", "restaurant", 1),
    ("amenity", "fast_food",  "restaurant", 1),
    ("amenity", "cafe",       "restaurant", 1),
    ("shop",    "mall",       "mall",       1),
    ("shop",    "supermarket","mall",       1),
    ("leisure", "park",       "park",       1),
    ("leisure", "garden",     "park",       1),
    ("amenity", "townhall",   "government", 3),
    ("office",  "government", "government", 3),
    ("amenity", "courthouse", "government", 3),
    ("amenity", "police",     "government", 3),
]

OVERPASS_URL = "https://overpass-api.de/api/interpreter"


def _build_overpass_query() -> str:
    """Build a single Overpass QL query for all target POI types."""
    lines = ["[out:json][timeout:120];", "("]
    for osm_key, osm_value, _, _ in TAG_MAP:
        lines.append(f'  node["{osm_key}"="{osm_value}"]({BBOX});')
    lines.append(");")
    lines.append("out body;")
    return "\n".join(lines)


def _classify_element(tags: dict) -> tuple:
    """Return (category, sensitivity_score) for a given OSM element."""
    for osm_key, osm_value, category, score in TAG_MAP:
        if tags.get(osm_key) == osm_value:
            return category, score
    return None, None


def seed_poi_data():
    """Fetch Bangalore POIs from Overpass and insert into the poi table."""
    query = _build_overpass_query()
    print("📡 Querying Overpass API for Bangalore POIs …")

    headers = {
        "User-Agent": "GeoShield_App/1.0 (contact@geoshield.local)"
    }
    
    # 1. Changed requests.get to requests.post
    # 2. Changed params= to data=
    # 3. Added headers=headers
    resp = requests.post(OVERPASS_URL, data={"data": query}, headers=headers, timeout=180)
    resp.raise_for_status()
    elements = resp.json().get("elements", [])
    print(f"   ↳ received {len(elements)} raw elements")

    db = SessionLocal()
    inserted = 0
    
    try:
        for el in elements:
            if el.get("type") != "node":
                continue
                
            tags = el.get("tags", {})
            category, score = _classify_element(tags)
            if category is None:
                continue

            lat = el["lat"]
            lon = el["lon"]
            
            # Safe fallback for missing names
            raw_name = tags.get("name", None)
            name = raw_name if raw_name else f"Unnamed {category.title()}"

            try:
                db.execute(
                    text(
                        """
                        INSERT INTO poi (name, category, latitude, longitude, geom, sensitivity_score)
                        VALUES (:name, :category, :lat, :lon, ST_SetSRID(ST_Point(:lon, :lat), 4326), :score)
                        """
                    ),
                    {"name": name, "category": category, "lat": lat, "lon": lon, "score": score},
                )
                inserted += 1
                
                # Commit every 100 rows to save progress!
                if inserted % 100 == 0:
                    db.commit()
                    
            except Exception as inner_e:
                # If ONE specific POI fails, print the error but keep the loop going
                db.rollback()
                print(f"⚠️ Failed to insert POI {name}: {inner_e}")
                continue

        # Final commit for the remaining rows
        db.commit()
        print(f"✅ Successfully inserted {inserted} POIs into the `poi` table.")
        
    except Exception as e:
        print(f"❌ Fatal Error during seeding: {e}")
        db.rollback()
    finally:
        db.close()
