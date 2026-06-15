"""
GeoShield Backend — Privacy‑Preserving Location Middleware

Run:  uvicorn app.main:app --reload
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
from app.ml.model_loader import load_model
from app.api.location_routes import router as location_router
from app.api.dashboard_routes import router as dashboard_router

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s — %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("geoshield")


# ── Lifespan (startup / shutdown) ────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ──
    logger.info("Initialising database (PostGIS + tables) …")
    init_db()
    logger.info("✅ Database initialised.")
    

    logger.info("Loading ML model …")
    load_model()
    logger.info("✅ ML model loaded and cached.")

    logger.info("Initialising simulated active users …")
    from app.services.user_simulation_service import (
        initialize_simulated_users,
        start_user_simulation,
    )
    initialize_simulated_users()
    simulation_task = start_user_simulation()
    logger.info("✅ User simulation running.")

    yield

    # ── Shutdown ──
    simulation_task.cancel()
    logger.info("GeoShield server shutting down.")


# ── FastAPI app ───────────────────────────────────────────────────────────────

app = FastAPI(
    title="GeoShield Backend",
    description="Privacy Preserving Location Middleware",
    version="1.0",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routes ────────────────────────────────────────────────────────────────────
app.include_router(location_router)
app.include_router(dashboard_router)
