"""
User Simulation Service — generate and move simulated active users.

On startup:
  • Populate the `active_users` table with 3 000 users randomly
    distributed within the Bangalore bounding box.

Background loop:
  • Every MOVE_INTERVAL seconds, shift each user by a small random
    offset (~30–50 m) to simulate natural movement.
"""

import asyncio
import logging
from datetime import datetime

import numpy as np
from sqlalchemy import text

from app.database import SessionLocal

logger = logging.getLogger("geoshield")

# ── Bangalore bounding box ────────────────────────────────────────────────────
LAT_MIN, LAT_MAX = 12.85, 13.15
LON_MIN, LON_MAX = 77.45, 77.75

NUM_USERS = 3000          # initial simulated user count
MOVE_INTERVAL = 8         # seconds between position updates
MOVE_DELTA = 0.0003       # max lat/lon shift per tick  (~33 m)
BATCH_SIZE = 500


# ── Initialisation ────────────────────────────────────────────────────────────

def initialize_simulated_users() -> None:
    """
    Seed the active_users table with NUM_USERS random positions
    inside the Bangalore bounding box.  Clears existing rows first.
    """
    rng = np.random.default_rng(seed=None)   # non‑deterministic
    lats = rng.uniform(LAT_MIN, LAT_MAX, size=NUM_USERS)
    lons = rng.uniform(LON_MIN, LON_MAX, size=NUM_USERS)
    now = datetime.utcnow()

    db = SessionLocal()
    try:
        db.execute(text("DELETE FROM active_users"))

        for start in range(0, NUM_USERS, BATCH_SIZE):
            end = min(start + BATCH_SIZE, NUM_USERS)
            values = []
            params = {}
            for i in range(start, end):
                idx = i - start
                values.append(
                    f"(:lat{idx}, :lon{idx}, "
                    f"ST_SetSRID(ST_Point(:lon{idx}, :lat{idx}), 4326), :ts)"
                )
                params[f"lat{idx}"] = float(lats[i])
                params[f"lon{idx}"] = float(lons[i])
            params["ts"] = now

            sql = (
                "INSERT INTO active_users (latitude, longitude, geom, last_updated) "
                "VALUES " + ", ".join(values)
            )
            db.execute(text(sql), params)
            db.commit()

        logger.info("🧑‍🤝‍🧑 Initialised %d simulated active users.", NUM_USERS)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


# ── Movement loop ─────────────────────────────────────────────────────────────

def _move_users_once() -> None:
    """Shift every active user by a small random offset."""
    db = SessionLocal()
    try:
        db.execute(
            text(
                """
                UPDATE active_users
                SET
                    latitude  = LEAST(GREATEST(latitude  + (random() * 2 - 1) * :delta, :lat_min), :lat_max),
                    longitude = LEAST(GREATEST(longitude + (random() * 2 - 1) * :delta, :lon_min), :lon_max),
                    last_updated = NOW()
                """
            ),
            {
                "delta": MOVE_DELTA,
                "lat_min": LAT_MIN,
                "lat_max": LAT_MAX,
                "lon_min": LON_MIN,
                "lon_max": LON_MAX,
            },
        )
        # Sync the geom column to match the new lat/lon
        db.execute(
            text(
                """
                UPDATE active_users
                SET geom = ST_SetSRID(ST_Point(longitude, latitude), 4326)
                """
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


async def _simulation_loop() -> None:
    """Async loop that triggers user movement every MOVE_INTERVAL seconds."""
    while True:
        await asyncio.sleep(MOVE_INTERVAL)
        try:
            _move_users_once()
        except Exception as exc:
            logger.error("User simulation tick failed: %s", exc)


def start_user_simulation() -> asyncio.Task:
    """Kick off the background movement loop and return the task handle."""
    loop = asyncio.get_event_loop()
    task = loop.create_task(_simulation_loop())
    logger.info("🔄 User simulation loop started (interval=%ds).", MOVE_INTERVAL)
    return task
