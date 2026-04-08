"""
Seed the database with POI data.

Usage (from the backend/ directory):
    python -m app.db.seed_data          # seed POI data
"""

import sys
import os

# Allow running as  python -m app.db.seed_data  from backend/
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from app.database import init_db
from app.db.seed_poi import seed_poi_data


def main():
    print("🔧 Initialising database (PostGIS + tables) …")
    init_db()
    seed_poi_data()
    print("\n✅ Seeding complete.")


if __name__ == "__main__":
    main()
