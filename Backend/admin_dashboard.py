"""
GeoShield — Real-Time Admin Dashboard
======================================
Visualises the privacy engine in action: simulated users, K-anonymity
clusters, Laplace noise displacement, and ML-predicted privacy parameters.

Run:
    streamlit run admin_dashboard.py

Requirements (on top of Backend/requirements.txt):
    pip install streamlit pydeck python-dotenv
"""

import os
import math
import time
import logging
from pathlib import Path
from datetime import datetime, timezone

import streamlit as st
import pandas as pd
import numpy as np
import pydeck as pdk
import requests
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

# ── Page config (must be first Streamlit call) ───────────────────────────────
st.set_page_config(
    page_title="GeoShield — Admin Dashboard",
    page_icon="🛡️",
    layout="wide",
    initial_sidebar_state="expanded",
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("geoshield-admin")

# ── Constants ────────────────────────────────────────────────────────────────
# Default viewport: Bangalore city centre
DEFAULT_LAT = 12.9716
DEFAULT_LON = 77.5946
DEFAULT_ZOOM = 11.5

# Category → colour mapping for POI markers
# ── Category → colour mapping for POI markers ────────────────────────────────
# Updated to avoid clashing with Real (Red), Protected (Green), and Users (Blue)
POI_COLOURS = {
    "hospital":   [236, 72, 153, 200],   # Pink
    "bank":       [234, 179, 8, 200],    # Golden Yellow
    "school":     [139, 92, 246, 200],   # Purple/Violet
    "restaurant": [251, 146, 60, 200],   # Coral/Light Orange
    "mall":       [6, 182, 212, 200],    # Cyan/Teal
    "park":       [13, 148, 136, 200],   # Dark Muted Emerald (Distinct from bright protected green)
    "government": [148, 163, 184, 200],  # Slate Gray
}
DEFAULT_POI_COLOUR = [100, 100, 100, 180]

# ── Environment & DB ─────────────────────────────────────────────────────────

def _env_path() -> Path:
    return Path(__file__).resolve().parent / ".env"


@st.cache_resource
def get_db_engine():
    """
    Create a SQLAlchemy engine from .env vars.
    Cached as a resource (lives for the session lifetime).
    """
    env_path = _env_path()
    if env_path.exists():
        load_dotenv(dotenv_path=str(env_path), override=False)

    host = os.getenv("DATABASE_HOST", "localhost")
    port = os.getenv("DATABASE_PORT", "5432")
    name = os.getenv("DATABASE_NAME", "geoshield")
    user = os.getenv("DATABASE_USER", "postgres")
    password = os.getenv("DATABASE_PASSWORD", "")
    backend_url = os.getenv("BACKEND_URL", "http://localhost:8000")

    db_url = f"postgresql+psycopg2://{user}:{password}@{host}:{port}/{name}"
    try:
        engine = create_engine(db_url, pool_size=3, max_overflow=5, pool_pre_ping=True)
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        logger.info("DB connected successfully.")
        return engine, backend_url.rstrip("/")
    except SQLAlchemyError:
        logger.exception("DB connection failed.")
        return None, backend_url.rstrip("/")


# ── Data fetchers (cached to avoid hammering the DB) ─────────────────────────

@st.cache_data(ttl=10)
def fetch_active_users(_engine) -> pd.DataFrame:
    """
    Fetch all simulated active users from the active_users table.
    Cached for 10 seconds — the simulation loop updates every 8s anyway.
    """
    try:
        q = "SELECT latitude, longitude FROM active_users"
        df = pd.read_sql_query(q, _engine)
        return df
    except Exception:
        logger.exception("Failed to fetch active_users.")
        return pd.DataFrame(columns=["latitude", "longitude"])


@st.cache_data(ttl=60)
def fetch_pois(_engine) -> pd.DataFrame:
    """
    Fetch all POIs. Cached for 60 seconds — POIs rarely change.
    """
    try:
        q = "SELECT name, category, latitude, longitude, sensitivity_score FROM poi"
        df = pd.read_sql_query(q, _engine)
        return df
    except Exception:
        logger.exception("Failed to fetch POIs.")
        return pd.DataFrame(columns=["name", "category", "latitude", "longitude", "sensitivity_score"])

def fetch_live_monitor(backend_url: str) -> dict | None:
    """Poll the /api/live-monitor endpoint for the latest queue entry."""
    try:
        r = requests.get(f"{backend_url}/api/live-monitor", timeout=3)
        if r.status_code == 200:
            entries = r.json()
            if entries:
                return entries[-1]  # most recent entry
    except Exception:
        logger.exception("Failed to poll /api/live-monitor.")
    return None


def add_laplace_noise(value: float, epsilon: float, sensitivity: float = 1.0) -> float:
    """
    Apply Laplace DP noise to a coordinate — mirrors the mobile app's
    laplace.ts / MockLocationService.kt logic exactly.
    """
    DEGREE_NOISE_SCALE = 0.00008
    safe_epsilon = max(epsilon, 0.0001)
    scale = sensitivity / safe_epsilon
    # sampleLaplace: inverse CDF of Laplace distribution
    u = np.random.uniform(-0.5, 0.5)
    sign = -1.0 if u < 0 else 1.0
    noise = -scale * sign * math.log(1 - 2 * abs(u))
    return value + noise * DEGREE_NOISE_SCALE


# ── Helpers ──────────────────────────────────────────────────────────────────

def haversine_meters(lat1, lon1, lat2, lon2) -> float:
    """Great-circle distance in metres."""
    R = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def check_backend_health(backend_url: str) -> bool:
    try:
        r = requests.get(f"{backend_url}/health", timeout=2)
        return r.status_code == 200
    except Exception:
        return False


def send_dashboard_request(backend_url: str, lat: float, lon: float, speed: float) -> dict | None:
    """Send a location to the /api/dashboard-state endpoint."""
    payload = {
        "latitude": lat,
        "longitude": lon,
        "speed": speed,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    try:
        r = requests.post(f"{backend_url}/api/dashboard-state", json=payload, timeout=10)
        if r.status_code == 200:
            return r.json()
        else:
            st.error(f"Backend returned HTTP {r.status_code}: {r.text[:300]}")
            return None
    except requests.RequestException as e:
        st.error(f"Request failed: {e}")
        return None


def generate_circle_polygon(lat: float, lon: float, radius_m: float, n_points: int = 64) -> list:
    """
    Generate a list of [lon, lat] points forming a circle polygon
    for pydeck PolygonLayer. Uses spherical offset approximation.
    """
    coords = []
    for i in range(n_points + 1):
        angle = 2 * math.pi * i / n_points
        # Convert radius from metres to degrees (approximate)
        dlat = (radius_m * math.cos(angle)) / 111_320.0
        dlon = (radius_m * math.sin(angle)) / (111_320.0 * math.cos(math.radians(lat)) + 1e-9)
        coords.append([lon + dlon, lat + dlat])
    return coords


# ── Pydeck Map Builder ───────────────────────────────────────────────────────

# ── Pydeck Map Builder ───────────────────────────────────────────────────────

def build_map(
    active_users_df: pd.DataFrame,
    pois_df: pd.DataFrame,
    result: dict | None = None,
    show_users: bool = True,
    show_pois: bool = True,
) -> pdk.Deck:
    """Build the pydeck map with standardized tooltips and classic OSM base map."""
    
    osm_layer = pdk.Layer(
        "TileLayer",
        data="https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        min_zoom=0,
        max_zoom=19,
        opacity=0.4, # Faded a bit more to 40%
        id="osm-base",
    )
    layers = [osm_layer]

    # ── Layer 1: Simulated active users ───────────
    if show_users and not active_users_df.empty:
        df_users = active_users_df.copy()
        df_users["label"] = "Simulated User"
        
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=df_users,
                get_position=["longitude", "latitude"],
                get_radius=15, # 3. Reduced from 30 to 15 (less messy)
                get_fill_color=[70, 130, 230, 60], # Reduced opacity
                pickable=True,
                auto_highlight=True,
                id="active-users",
            )
        )

    # ── Layer 2: POIs ─────────────────────────────
    if show_pois and not pois_df.empty:
        df_pois = pois_df.copy()
        df_pois["color"] = df_pois["category"].apply(
            lambda c: POI_COLOURS.get(c, DEFAULT_POI_COLOUR)
        )
        df_pois["label"] = df_pois.apply(
            lambda row: f"{row['name'] if pd.notna(row['name']) else 'Unknown'} ({str(row['category']).title()})", 
            axis=1
        )
        
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=df_pois,
                get_position=["longitude", "latitude"],
                get_radius=25, # 5. Reduced from 50 to 25 (less messy)
                get_fill_color="color",
                pickable=True,
                auto_highlight=True,
                id="pois",
            )
        )

    view_lat = DEFAULT_LAT
    view_lon = DEFAULT_LON
    view_zoom = DEFAULT_ZOOM

    # ── Layers from a privacy request result ─────────────────────────────
    if result:
        real_lat = result["real_lat"]
        real_lon = result["real_lon"]
        prot_lat = result["protected_lat"]
        prot_lon = result["protected_lon"]
        zone_lat = result["zone_center_lat"]
        zone_lng = result["zone_center_lng"]
        zone_r = result["zone_radius_meters"]
        neighbours = result.get("k_neighbours", [])

        # Dynamic viewport
        all_lats = [real_lat, prot_lat, zone_lat] + [n["lat"] for n in neighbours]
        all_lons = [real_lon, prot_lon, zone_lng] + [n["lon"] for n in neighbours]
        view_lat = sum(all_lats) / len(all_lats)
        view_lon = sum(all_lons) / len(all_lons)
        
        span = max(max(all_lats) - min(all_lats), max(all_lons) - min(all_lons), 0.001)
        view_zoom = max(10, min(16, 14 - math.log2(span / 0.01 + 1e-9)))

        # Layer 3: Privacy zone circle
        circle_coords = generate_circle_polygon(zone_lat, zone_lng, zone_r)
        zone_df = pd.DataFrame([{"polygon": [circle_coords]}])
        layers.append(
            pdk.Layer(
                "PolygonLayer",
                data=zone_df,
                get_polygon="polygon",
                get_fill_color=[70, 130, 230, 40],
                get_line_color=[70, 130, 230, 180],
                get_line_width=2,
                filled=True,
                wireframe=True,
                pickable=False, # Not pickable, so tooltip won't trigger
                id="zone-circle",
            )
        )

        # Layer 4: K-nearest neighbours
        if neighbours:
            nbr_df = pd.DataFrame(neighbours)
            # Rename lat/lon to match tooltip, and add label
            nbr_df = nbr_df.rename(columns={"lat": "latitude", "lon": "longitude"})
            nbr_df["label"] = "K-Neighbour"
            
            layers.append(
                pdk.Layer(
                    "ScatterplotLayer",
                    data=nbr_df,
                    get_position=["longitude", "latitude"],
                    get_radius=60,
                    get_fill_color=[255, 165, 0, 220],
                    pickable=True,
                    auto_highlight=True,
                    id="k-neighbours",
                )
            )

        # Layer 5: Displacement arc
        arc_df = pd.DataFrame([{
            "source_lat": real_lat, "source_lon": real_lon,
            "target_lat": prot_lat, "target_lon": prot_lon,
        }])
        layers.append(
            pdk.Layer(
                "ArcLayer",
                data=arc_df,
                get_source_position=["source_lon", "source_lat"],
                get_target_position=["target_lon", "target_lat"],
                get_source_color=[220, 50, 50, 200],
                get_target_color=[34, 197, 94, 200],
                get_width=3,
                pickable=False,
                id="displacement-arc",
            )
        )

        # Layer 6: Real location
        real_df = pd.DataFrame([{
            "latitude": real_lat, "longitude": real_lon, "label": "REAL LOCATION"
        }])
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=real_df,
                get_position=["longitude", "latitude"],
                get_radius=5, # Reduced from 100 to 5 meters
                get_fill_color=[220, 50, 50, 230],
                get_line_color=[255, 255, 255, 255],
                stroked=True,
                line_width_min_pixels=2,
                radius_min_pixels=6, # Prevents dot from vanishing when zooming out
                pickable=True,
                auto_highlight=True,
                id="real-location",
            )
        )

        # Layer 7: Protected location
        prot_df = pd.DataFrame([{
            "latitude": prot_lat, "longitude": prot_lon, "label": "PROTECTED LOCATION"
        }])
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=prot_df,
                get_position=["longitude", "latitude"],
                get_radius=5, # Reduced from 100 to 5 meters
                get_fill_color=[34, 197, 94, 230],
                get_line_color=[255, 255, 255, 255],
                stroked=True,
                line_width_min_pixels=2,
                radius_min_pixels=6, # Prevents dot from vanishing when zooming out
                pickable=True,
                auto_highlight=True,
                id="protected-location",
            )
        )

    # ── ViewState ────────────────────────────────────────────────────────
    view_state = pdk.ViewState(
        latitude=view_lat,
        longitude=view_lon,
        zoom=view_zoom,
        pitch=30,
        bearing=0,
    )

    return pdk.Deck(
        layers=layers,
        initial_view_state=view_state,
        map_style=None, # <--- Changed from "dark" to None so OSM tiles show through!
        tooltip={
            "html": "<b>{label}</b><br/>Lat: {latitude}<br/>Lon: {longitude}",
            "style": {"backgroundColor": "#1a1a2e", "color": "white", "borderRadius": "4px", "padding": "10px"},
        },
    )


# ── Custom CSS ───────────────────────────────────────────────────────────────

def inject_custom_css():
    st.markdown("""
    <style>
    /* Dark premium theme overrides */
    .stApp {
        background: linear-gradient(135deg, #0f0f1a 0%, #1a1a2e 50%, #16213e 100%);
    }

    /* Sidebar styling */
    section[data-testid="stSidebar"] {
        background: linear-gradient(180deg, #0f0f1a 0%, #1a1a2e 100%);
        border-right: 1px solid rgba(70, 130, 230, 0.2);
    }

    /* Metric cards */
    div[data-testid="stMetric"] {
        background: rgba(70, 130, 230, 0.08);
        border: 1px solid rgba(70, 130, 230, 0.2);
        border-radius: 12px;
        padding: 16px;
        transition: all 0.3s ease;
    }
    div[data-testid="stMetric"]:hover {
        border-color: rgba(70, 130, 230, 0.5);
        box-shadow: 0 0 20px rgba(70, 130, 230, 0.15);
    }
    div[data-testid="stMetric"] label {
        color: #8b9dc3 !important;
        font-size: 0.8rem !important;
        text-transform: uppercase;
        letter-spacing: 0.05em;
    }
    div[data-testid="stMetric"] [data-testid="stMetricValue"] {
        color: #e0e6ed !important;
        font-weight: 700;
    }

    /* Header styling */
    h1 {
        background: linear-gradient(90deg, #4682e6, #22c55e);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        font-weight: 800;
    }
    h2, h3 {
        color: #c0c8d8 !important;
    }

    /* Status badges */
    .status-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 12px;
        border-radius: 20px;
        font-size: 0.8rem;
        font-weight: 600;
    }
    .status-online {
        background: rgba(34, 197, 94, 0.15);
        color: #22c55e;
        border: 1px solid rgba(34, 197, 94, 0.3);
    }
    .status-offline {
        background: rgba(220, 50, 50, 0.15);
        color: #dc3232;
        border: 1px solid rgba(220, 50, 50, 0.3);
    }

    /* Privacy parameter gauges */
    .param-card {
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 12px;
        padding: 16px;
        margin-bottom: 10px;
    }
    .param-label {
        color: #8b9dc3;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        margin-bottom: 4px;
    }
    .param-value {
        font-size: 1.8rem;
        font-weight: 800;
        margin-bottom: 2px;
    }
    .param-description {
        color: #6b7b8f;
        font-size: 0.7rem;
    }

    /* Map legend */
    .legend-item {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 4px 0;
        font-size: 0.78rem;
        color: #8b9dc3;
    }
    .legend-dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        flex-shrink: 0;
    }

    /* Divider */
    .glow-divider {
        height: 1px;
        background: linear-gradient(90deg, transparent, rgba(70, 130, 230, 0.4), transparent);
        margin: 16px 0;
    }

    /* Hide Streamlit branding */
    #MainMenu {visibility: hidden;}
    footer {visibility: hidden;}
    header {visibility: hidden;}

    /* Scrollbar */
    ::-webkit-scrollbar { width: 6px; }
    ::-webkit-scrollbar-track { background: #0f0f1a; }
    ::-webkit-scrollbar-thumb { background: #4682e6; border-radius: 3px; }
    </style>
    """, unsafe_allow_html=True)


# ── Sidebar Rendering ────────────────────────────────────────────────────────

def render_sidebar(backend_url: str, backend_alive: bool):
    """Render the sidebar with controls and live metrics."""
    with st.sidebar:
        st.markdown("# 🛡️ GeoShield")
        st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)

        # ── Backend status ───────────────────────────────────────────
        if backend_alive:
            st.markdown(
                '<span class="status-badge status-online">● Backend Online</span>',
                unsafe_allow_html=True,
            )
        else:
            st.markdown(
                '<span class="status-badge status-offline">● Backend Offline</span>',
                unsafe_allow_html=True,
            )

        st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)

        # ── Location Input Form ──────────────────────────────────────
        st.markdown("### 📍 Send Location")
        with st.form("location_form", clear_on_submit=False):
            col1, col2 = st.columns(2)
            with col1:
                lat = st.number_input("Latitude", value=12.9716, format="%.6f", min_value=-90.0, max_value=90.0)
            with col2:
                lon = st.number_input("Longitude", value=77.5946, format="%.6f", min_value=-180.0, max_value=180.0)
            speed = st.slider("Speed (m/s)", min_value=0.0, max_value=30.0, value=1.5, step=0.5)
            submitted = st.form_submit_button(
                "🛡️ Protect Location",
            )

        if submitted and backend_alive:
            result = send_dashboard_request(backend_url, lat, lon, speed)
            if result:
                st.session_state["latest_result"] = result
                # Append to request history
                if "request_history" not in st.session_state:
                    st.session_state["request_history"] = []
                st.session_state["request_history"].append({
                    "time": datetime.now().strftime("%H:%M:%S"),
                    "real_lat": result["real_lat"],
                    "real_lon": result["real_lon"],
                    "prot_lat": result["protected_lat"],
                    "prot_lon": result["protected_lon"],
                    "k": result["k"],
                    "l": result["l"],
                    "ε": result["epsilon"],
                    "dist_m": result["noise_distance_meters"],
                })
                st.rerun()
        elif submitted and not backend_alive:
            st.error("Backend is offline. Start the FastAPI server first.")

        st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)

        # ── Live Metrics (from last request) ─────────────────────────
        result = st.session_state.get("latest_result")
        if result:
            st.markdown("### 🤖 ML-Predicted Parameters")

            # K-Anonymity
            st.markdown(f"""
            <div class="param-card">
                <div class="param-label">K-Anonymity</div>
                <div class="param-value" style="color: #f59e0b;">{result['k']}</div>
                <div class="param-description">Users in anonymity cluster</div>
            </div>
            """, unsafe_allow_html=True)

            # L-Diversity
            st.markdown(f"""
            <div class="param-card">
                <div class="param-label">L-Diversity</div>
                <div class="param-value" style="color: #8b5cf6;">{result['l']}</div>
                <div class="param-description">Distinct POI categories in zone</div>
            </div>
            """, unsafe_allow_html=True)

            # Epsilon
            st.markdown(f"""
            <div class="param-card">
                <div class="param-label">Epsilon (ε)</div>
                <div class="param-value" style="color: #06b6d4;">{result['epsilon']:.4f}</div>
                <div class="param-description">Differential privacy noise budget</div>
            </div>
            """, unsafe_allow_html=True)

            # Distance offset
            st.markdown(f"""
            <div class="param-card">
                <div class="param-label">Displacement</div>
                <div class="param-value" style="color: #22c55e;">{result['noise_distance_meters']:.0f}m</div>
                <div class="param-description">Real → Protected offset</div>
            </div>
            """, unsafe_allow_html=True)

            st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)

            # Context features
            ctx = result.get("context", {})
            if ctx:
                st.markdown("### 🔎 Context Features")
                c1, c2 = st.columns(2)
                c1.metric("Sensitivity", ctx.get("sensitivity", "—"))
                c2.metric("Density", ctx.get("density_count", "—"))
                c1.metric("Time of Day", "Day ☀️" if ctx.get("time_of_day") == 0 else "Night 🌙")
                c2.metric("Nearest POI", ctx.get("poi_type", "—").title())
                if ctx.get("poi_distance") is not None:
                    st.caption(f"POI distance: {ctx['poi_distance']:.0f} m")

            st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)
            st.markdown("### 📊 Zone Details")
            st.metric("Zone Radius", f"{result['zone_radius_meters']} m")
            st.caption(
                f"Centre: ({result['zone_center_lat']:.6f}, {result['zone_center_lng']:.6f})"
            )
        else:
            st.info("Send a location to see ML predictions.")

        st.markdown('<div class="glow-divider"></div>', unsafe_allow_html=True)
        st.caption("GeoShield Admin Dashboard v1.0")


# ── Main UI ──────────────────────────────────────────────────────────────────

def main():
    inject_custom_css()

    # ── Initialise connections ───────────────────────────────────────
    engine, backend_url = get_db_engine()
    backend_alive = check_backend_health(backend_url)

    # ── Poll the live-monitor queue for the latest entry ─────────────
    if backend_alive:
        latest = fetch_live_monitor(backend_url)
        if latest:
            last_id = st.session_state.get("last_request_id")
            if latest.get("request_id") != last_id:
                # Locally simulate Laplace noise on the REAL location
                # (mirrors frontend: applyLaplaceNoiseToLocation(lat, lon, epsilon))
                eps = latest.get("epsilon", 0.1)
                real_lat = latest["real_lat"]
                real_lon = latest["real_lon"]
                # Save zone center BEFORE overwriting (queue stores zone_center as protected_lat/lon)
                latest["zone_center_lat"] = latest["protected_lat"]
                latest["zone_center_lng"] = latest["protected_lon"]
                # Apply noise to the REAL coordinates, same as mobile frontend
                prot_lat = add_laplace_noise(real_lat, eps)
                prot_lon = add_laplace_noise(real_lon, eps)
                noise_dist = haversine_meters(real_lat, real_lon, prot_lat, prot_lon)
                latest["protected_lat"] = prot_lat
                latest["protected_lon"] = prot_lon
                latest["noise_distance_meters"] = round(noise_dist, 2)
                st.session_state["latest_result"] = latest
                st.session_state["last_request_id"] = latest.get("request_id")

    # ── Sidebar (controls + metrics) ─────────────────────────────────
    render_sidebar(backend_url, backend_alive)

    # ── Header ───────────────────────────────────────────────────────
    st.markdown("# GeoShield — Real-Time Privacy Visualiser")

    # ── Stats row ────────────────────────────────────────────────────
    if engine is not None:
        users_df = fetch_active_users(engine)
        pois_df = fetch_pois(engine)
    else:
        users_df = pd.DataFrame(columns=["latitude", "longitude"])
        pois_df = pd.DataFrame(columns=["name", "category", "latitude", "longitude", "sensitivity_score"])
        st.warning("⚠️ Database connection failed. Check `.env` and PostgreSQL.")

    # Top KPI row
    # Top KPI row
    kpi1, kpi2, kpi3, kpi4 = st.columns(4)
    kpi1.metric("Simulated Users", f"{len(users_df):,}")
    kpi2.metric("POIs Loaded", f"{len(pois_df):,}")
    result = st.session_state.get("latest_result")
    kpi3.metric(
        "Last K Value",
        result["k"] if result else "—",
    )
    kpi4.metric(
        "Last Displacement",
        f"{result['noise_distance_meters']:.0f} m" if result else "—",
    )

    st.markdown("---")

    # ── Map Presentation Controls ────────────────────────────────────
    st.markdown("### 🗺️ Map Layers")
    col_t1, col_t2, col_blank = st.columns([1, 1, 3])
    with col_t1:
        # Default is False (Off) for a clean presentation view
        show_users = st.toggle("👥 Show Simulated Users", value=False)
    with col_t2:
        # Default is False (Off) for a clean presentation view
        show_pois = st.toggle("🏪 Show Points of Interest (POIs)", value=False)
    
    st.markdown("---")

    # Map legend
    # ... (Keep your existing legend code here) ...

    # Map legend
    legend_col, refresh_col = st.columns([4, 1])
    with legend_col:
        st.markdown("""
        <div style="display: flex; gap: 24px; flex-wrap: wrap; margin-bottom: 8px;">
            <div class="legend-item"><div class="legend-dot" style="background: rgba(70,130,230,0.6);"></div> Simulated Users (3,000)</div>
            <div class="legend-item"><div class="legend-dot" style="background: #dc3232;"></div> Real Location</div>
            <div class="legend-item"><div class="legend-dot" style="background: #22c55e;"></div> Protected Location</div>
            <div class="legend-item"><div class="legend-dot" style="background: #ffa500;"></div> K-Nearest Neighbours</div>
            <div class="legend-item"><div class="legend-dot" style="background: rgba(70,130,230,0.3); border: 1px solid rgba(70,130,230,0.7);"></div> Privacy Zone</div>
        </div>
        """, unsafe_allow_html=True)
    with refresh_col:
        if st.button("🔄 Refresh Users"):
            st.cache_data.clear()
            st.rerun()

    # Build and render the pydeck map
    # Build and render the pydeck map
    deck = build_map(users_df, pois_df, result, show_users, show_pois) # <--- Update this line
    st.pydeck_chart(deck, width="stretch", height=620)

    # ── Request History Table ────────────────────────────────────────
    st.markdown("---")
    st.markdown("### 📜 Request History")
    history = st.session_state.get("request_history", [])
    if history:
        hist_df = pd.DataFrame(history)
        # Most recent first
        hist_df = hist_df.iloc[::-1].reset_index(drop=True)
        st.dataframe(
            hist_df,
            width="stretch",
            height=min(300, 40 + 35 * len(hist_df)),
            column_config={
                "time": st.column_config.TextColumn("Time", width="small"),
                "real_lat": st.column_config.NumberColumn("Real Lat", format="%.6f"),
                "real_lon": st.column_config.NumberColumn("Real Lon", format="%.6f"),
                "prot_lat": st.column_config.NumberColumn("Prot Lat", format="%.6f"),
                "prot_lon": st.column_config.NumberColumn("Prot Lon", format="%.6f"),
                "k": st.column_config.NumberColumn("K", width="small"),
                "l": st.column_config.NumberColumn("L", width="small"),
                "ε": st.column_config.NumberColumn("ε", format="%.4f"),
                "dist_m": st.column_config.NumberColumn("Offset (m)", format="%.1f"),
            },
        )
    else:
        st.info("No requests sent yet. Use the sidebar form to send a location.")

    # ── Auto-refresh every 15 seconds for live simulation updates ────
    # (Uncomment the line below if you want periodic auto-refresh of the user positions)
    time.sleep(10)
    st.rerun()


if __name__ == "__main__":
    main()
