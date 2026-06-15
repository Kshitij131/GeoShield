"""
Requirements:
pip install streamlit streamlit-folium plotly requests python-dotenv sqlalchemy psycopg2-binary pandas folium
"""

import os
import time
import threading
import random
import math
import logging
from pathlib import Path
from typing import Tuple, Dict, Any, List

import streamlit as st
from dotenv import load_dotenv
import pandas as pd
import requests
import plotly.express as px
import folium
from streamlit_folium import st_folium

from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError

# Page config
st.set_page_config(page_title="GeoShield — Monitoring & Simulator", layout="wide")
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("geoshield-dashboard")

# Globals for simulator thread safety
SIM_LOCK = threading.Lock()
SIM_HISTORY: List[Dict[str, Any]] = []  # simple in-memory history of simulator responses (not authoritative DB)

# Helpers ---------------------------------------------------------------------


def _env_path() -> Path:
    # .env assumed to be next to this file (Backend/.env)
    return Path(__file__).resolve().parent / ".env"


@st.cache_resource
def init_connection() -> Tuple[Any, str, str]:
    """
    Initialize a SQLAlchemy engine using env vars from Backend/.env.
    Returns (engine, log_table_name, backend_base_url) or (None, log_table, backend_url) on failure.
    """
    env_path = _env_path()
    if env_path.exists():
        load_dotenv(dotenv_path=str(env_path), override=False)
    # Read env vars with sensible defaults
    host = os.getenv("DATABASE_HOST", "localhost")
    port = os.getenv("DATABASE_PORT", "5432")
    name = os.getenv("DATABASE_NAME", "geoshield")
    user = os.getenv("DATABASE_USER", "postgres")
    password = os.getenv("DATABASE_PASSWORD", "")
    log_table = os.getenv("LOG_TABLE", "location_logs")
    backend_url = os.getenv("BACKEND_URL", "http://localhost:8000")
    # Build connection string
    db_url = f"postgresql+psycopg2://{user}:{password}@{host}:{port}/{name}"
    try:
        engine = create_engine(db_url, pool_size=5, max_overflow=10, pool_pre_ping=True)
        # quick sanity check
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        logger.info("Successfully connected to the database.")
        return engine, log_table, backend_url.rstrip("/")
    except SQLAlchemyError as e:
        logger.exception("Database connection failed.")
        return None, log_table, backend_url.rstrip("/")
    except Exception as e:
        logger.exception("Unexpected error initializing DB connection.")
        return None, log_table, backend_url.rstrip("/")


def check_backend_alive(backend_url: str, timeout: float = 1.0) -> bool:
    """
    Lightweight check for the FastAPI backend.
    Attempts GET on root or /docs; tolerates many responses; just ensures server reachable.
    """
    try:
        # Prefer a safe endpoint; fallback to health checks
        urls_to_try = [f"{backend_url}/health", f"{backend_url}/", f"{backend_url}/docs"]
        for u in urls_to_try:
            try:
                r = requests.get(u, timeout=timeout)
                if r.status_code < 500:
                    return True
            except requests.RequestException:
                continue
        # As last resort try the protect-location endpoint with small timeout (may return 405 if method wrong)
        r = requests.options(f"{backend_url}/protect-location", timeout=timeout)
        return r.status_code < 500
    except Exception:
        return False


@st.cache_data(ttl=5)
def fetch_metrics(limit: int = 20) -> Dict[str, Any]:
    """
    Fetch KPI metrics from DB. Cached for a few seconds for autos-refresh behavior.
    Returns dict with metrics and last_transactions DataFrame.
    """
    engine, log_table, backend = init_connection()
    metrics = {
        "total_registered_users": None,
        "total_location_requests": None,
        "mean_k": None,
        "mean_l": None,
        "mean_epsilon": None,
        "last_transactions": pd.DataFrame(),
    }
    if engine is None:
        return metrics
    try:
        # Total registered users (if users table exists)
        try:
            q = "SELECT COUNT(*) AS cnt FROM users"
            df_u = pd.read_sql_query(q, engine)
            metrics["total_registered_users"] = int(df_u["cnt"].iat[0])
        except Exception:
            metrics["total_registered_users"] = None

        # Total location requests processed
        try:
            q = f"SELECT COUNT(*) AS cnt FROM {log_table}"
            df_cnt = pd.read_sql_query(q, engine)
            metrics["total_location_requests"] = int(df_cnt["cnt"].iat[0])
        except Exception:
            metrics["total_location_requests"] = None

        # Mean privacy params
        try:
            q = f"SELECT AVG(k) AS mean_k, AVG(l) AS mean_l, AVG(epsilon) AS mean_eps FROM {log_table}"
            df_priv = pd.read_sql_query(q, engine)
            metrics["mean_k"] = float(df_priv["mean_k"].iat[0]) if df_priv["mean_k"].iat[0] is not None else None
            metrics["mean_l"] = float(df_priv["mean_l"].iat[0]) if df_priv["mean_l"].iat[0] is not None else None
            metrics["mean_epsilon"] = float(df_priv["mean_eps"].iat[0]) if df_priv["mean_eps"].iat[0] is not None else None
        except Exception:
            metrics["mean_k"] = metrics["mean_l"] = metrics["mean_epsilon"] = None

        # Last transactions
        try:
            q = f"""
            SELECT
              timestamp,
              user_id,
              COALESCE(real_lat, real_latitude, real_latitude_deg) AS real_lat,
              COALESCE(real_lon, real_longitude, real_longitude_deg) AS real_lon,
              COALESCE(protected_lat, protected_latitude, obf_lat) AS protected_lat,
              COALESCE(protected_lon, protected_longitude, obf_lon) AS protected_lon,
              method
            FROM {log_table}
            ORDER BY timestamp DESC
            LIMIT {limit};
            """
            df_last = pd.read_sql_query(q, engine)
            metrics["last_transactions"] = df_last
        except Exception:
            # Try a more minimal safe query
            try:
                q = f"SELECT * FROM {log_table} ORDER BY timestamp DESC LIMIT {limit}"
                df_last = pd.read_sql_query(q, engine)
                metrics["last_transactions"] = df_last
            except Exception:
                metrics["last_transactions"] = pd.DataFrame()
    except Exception as e:
        logger.exception("Error fetching metrics.")
    return metrics


# Utility: haversine distance (meters)
def haversine_meters(lat1, lon1, lat2, lon2) -> float:
    R = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


# Simulator ------------------------------------------------------------------


def _generate_initial_users(num_users: int, center_lat: float, center_lon: float, profile: str) -> List[Dict[str, Any]]:
    users = []
    for i in range(num_users):
        # random offset in degrees: ~0.001 deg ~ 111m
        offset_lat = random.uniform(-0.003, 0.003)
        offset_lon = random.uniform(-0.003, 0.003)
        lat = center_lat + offset_lat
        lon = center_lon + offset_lon
        # speed in m/s based on profile
        if profile == "Low":
            # faster, less privacy -> driving
            speed = random.uniform(5.0, 15.0)
        elif profile == "High":
            # more privacy -> slower (walking)
            speed = random.uniform(0.8, 1.7)
        else:  # Medium
            speed = random.uniform(1.5, 5.0)
        # heading in degrees
        heading = random.uniform(0, 360)
        users.append({"user_id": f"sim_{int(time.time()*1000)%100000}_{i}", "lat": lat, "lon": lon, "speed": speed, "heading": heading})
    return users


def _move_user(u: Dict[str, Any], interval_s: float) -> None:
    """
    Update user position with simple motion: move distance = speed * interval, convert meters to degrees approx.
    """
    # Movement in meters
    distance_m = u["speed"] * interval_s
    # Convert heading to radians
    heading_rad = math.radians(u["heading"])
    # Approx conversion: 1 degree latitude ~= 111320 meters
    delta_lat = (distance_m * math.cos(heading_rad)) / 111320.0
    # 1 degree longitude ~= 111320 * cos(lat)
    delta_lon = (distance_m * math.sin(heading_rad)) / (111320.0 * math.cos(math.radians(u["lat"]) + 1e-9))
    # random small heading drift
    u["lat"] += delta_lat
    u["lon"] += delta_lon
    u["heading"] = (u["heading"] + random.uniform(-20, 20)) % 360


def _parse_protect_response(resp_json: Dict[str, Any]) -> Dict[str, Any]:
    """
    Normalize possible response shapes from the FastAPI protect-location endpoint.
    """
    # Try many common key names
    def get_any(d, keys, default=None):
        for k in keys:
            if k in d and d[k] is not None:
                return d[k]
        return default

    protected_lat = get_any(resp_json, ["protected_lat", "protected_latitude", "obf_lat", "lat_protected", "lat_obfuscated"])
    protected_lon = get_any(resp_json, ["protected_lon", "protected_longitude", "obf_lon", "lon_protected", "lon_obfuscated"])
    k = get_any(resp_json, ["k", "K", "k_anonymity"])
    l = get_any(resp_json, ["l", "L", "l_diversity"])
    eps = get_any(resp_json, ["epsilon", "eps", "epsilon_value", "eps_value"])
    method = get_any(resp_json, ["method", "strategy", "algorithm"])
    return {"protected_lat": protected_lat, "protected_lon": protected_lon, "k": k, "l": l, "epsilon": eps, "method": method}


def run_simulator(num_users: int, interval_s: float, privacy_profile: str, center=(12.9716, 77.5946), backend_url: str = "http://localhost:8000"):
    """
    Background thread target: simulates mobile users and posts to backend.
    Persist results in global SIM_HISTORY and updates counters in st.session_state.
    """
    logger.info("Simulator thread starting.")
    with SIM_LOCK:
        SIM_HISTORY.clear()
    # initialize users and session state
    users = _generate_initial_users(num_users, center[0], center[1], privacy_profile)
    # store in session_state to persist across reruns
    st.session_state["sim_users"] = users
    st.session_state["sim_requests_sent"] = st.session_state.get("sim_requests_sent", 0)
    st.session_state["sim_errors"] = st.session_state.get("sim_errors", 0)
    protect_url = f"{backend_url}/protect-location"
    # loop until flag set False
    while st.session_state.get("sim_running", False):
        start_ts = time.time()
        for u in users:
            if not st.session_state.get("sim_running", False):
                break
            try:
                # move user
                _move_user(u, interval_s)
                payload = {
                    "user_id": u["user_id"],
                    "lat": float(u["lat"]),
                    "lon": float(u["lon"]),
                    "privacy_profile": privacy_profile.lower()
                }
                # send request
                r = requests.post(protect_url, json=payload, timeout=5)
                # try parse JSON safely
                parsed = {}
                try:
                    parsed = r.json() if r.content else {}
                except Exception:
                    parsed = {}
                parsed_norm = _parse_protect_response(parsed)
                # build history record
                rec = {
                    "timestamp": pd.Timestamp.utcnow(),
                    "user_id": u["user_id"],
                    "real_lat": u["lat"],
                    "real_lon": u["lon"],
                    "protected_lat": parsed_norm.get("protected_lat"),
                    "protected_lon": parsed_norm.get("protected_lon"),
                    "k": parsed_norm.get("k"),
                    "l": parsed_norm.get("l"),
                    "epsilon": parsed_norm.get("epsilon"),
                    "method": parsed_norm.get("method"),
                    "http_status": r.status_code,
                }
                with SIM_LOCK:
                    SIM_HISTORY.append(rec)
                    # keep size bounded
                    if len(SIM_HISTORY) > 5000:
                        SIM_HISTORY.pop(0)
                st.session_state["sim_requests_sent"] = st.session_state.get("sim_requests_sent", 0) + 1
            except requests.RequestException as e:
                logger.exception("Request error during simulation.")
                st.session_state["sim_errors"] = st.session_state.get("sim_errors", 0) + 1
            except Exception:
                logger.exception("Unexpected simulator error.")
                st.session_state["sim_errors"] = st.session_state.get("sim_errors", 0) + 1
        # sleep until next tick
        elapsed = time.time() - start_ts
        sleep_t = max(0.0, interval_s - elapsed)
        # break early if stopped
        for _ in range(int(max(1, math.ceil(sleep_t)))):
            if not st.session_state.get("sim_running", False):
                break
            time.sleep(1.0)
        # small final sleep for fractional part
        frac = sleep_t - int(sleep_t)
        if frac > 0 and st.session_state.get("sim_running", False):
            time.sleep(frac)
    logger.info("Simulator thread exiting.")


# Map rendering ---------------------------------------------------------------


def render_map_from_db(limit: int = 500):
    """
    Fetch latest location points and render folium map with red/green markers and polylines.
    """
    engine, log_table, backend = init_connection()
    center = (12.9716, 77.5946)
    m = folium.Map(location=center, zoom_start=12, tiles="CartoDB.Positron")

    if engine is None:
        folium.Marker(location=center, popup="DB unavailable").add_to(m)
        return m

    try:
        q = f"""
        SELECT user_id,
               timestamp,
               real_lat,
               real_lon,
               protected_lat,
               protected_lon
        FROM {log_table}
        WHERE real_lat IS NOT NULL OR protected_lat IS NOT NULL
        ORDER BY timestamp DESC
        LIMIT {limit};
        """
        df = pd.read_sql_query(q, engine)
        if df.empty:
            folium.Marker(location=center, popup="No location points found").add_to(m)
            return m

        # convert timestamps and aggregate by user_id for path plotting
        df["timestamp"] = pd.to_datetime(df["timestamp"])
        df = df.sort_values(["user_id", "timestamp"])
        grouped = df.groupby("user_id")

        for uid, group in grouped:
            # real path
            real_path = group[["real_lat", "real_lon"]].dropna().values.tolist()
            prot_path = group[["protected_lat", "protected_lon"]].dropna().values.tolist()

            # polylines
            if len(real_path) >= 2:
                folium.PolyLine(locations=real_path, color="red", weight=2.5, opacity=0.8).add_to(m)
            if len(prot_path) >= 2:
                folium.PolyLine(locations=prot_path, color="green", weight=2.5, opacity=0.8).add_to(m)

            # markers for last points
            if len(real_path) >= 1:
                last_real = real_path[-1]
                folium.CircleMarker(location=last_real, radius=4, color="red", fill=True, fill_opacity=0.9,
                                    popup=f"{uid} (real)").add_to(m)
            if len(prot_path) >= 1:
                last_prot = prot_path[-1]
                folium.CircleMarker(location=last_prot, radius=4, color="green", fill=True, fill_opacity=0.9,
                                    popup=f"{uid} (protected)").add_to(m)
    except Exception:
        logger.exception("Error rendering map from DB.")
        folium.Marker(location=center, popup="Error fetching map points").add_to(m)

    return m


# Privacy analytics ----------------------------------------------------------


def privacy_analytics(limit: int = 5000) -> Dict[str, Any]:
    """
    Compute histogram of Laplace noise distances and distributions of K and L.
    """
    engine, log_table, backend = init_connection()
    res = {"noise_distances": [], "k_counts": pd.Series(dtype=int), "l_counts": pd.Series(dtype=int)}
    if engine is None:
        return res
    try:
        q = f"""
        SELECT
          real_lat,
          real_lon,
          protected_lat,
          protected_lon,
          k, l
        FROM {log_table}
        WHERE real_lat IS NOT NULL OR protected_lat IS NOT NULL
        ORDER BY timestamp DESC
        LIMIT {limit};
        """
        df = pd.read_sql_query(q, engine)
        if df.empty:
            return res
        # compute distances
        distances = []
        for _, row in df.iterrows():
            try:
                if pd.isna(row["real_lat"]) or pd.isna(row["protected_lat"]):
                    continue
                d = haversine_meters(float(row["real_lat"]), float(row["real_lon"]), float(row["protected_lat"]), float(row["protected_lon"]))
                distances.append(d)
            except Exception:
                continue
        res["noise_distances"] = distances
        # k/l distributions
        try:
            res["k_counts"] = df["k"].value_counts(dropna=True).sort_index()
        except Exception:
            res["k_counts"] = pd.Series(dtype=int)
        try:
            res["l_counts"] = df["l"].value_counts(dropna=True).sort_index()
        except Exception:
            res["l_counts"] = pd.Series(dtype=int)
    except Exception:
        logger.exception("Error computing privacy analytics.")
    return res


# Main UI --------------------------------------------------------------------


def _ensure_session_state_defaults():
    if "sim_running" not in st.session_state:
        st.session_state["sim_running"] = False
    if "sim_thread" not in st.session_state:
        st.session_state["sim_thread"] = None
    if "sim_requests_sent" not in st.session_state:
        st.session_state["sim_requests_sent"] = 0
    if "sim_errors" not in st.session_state:
        st.session_state["sim_errors"] = 0
    if "sim_users" not in st.session_state:
        st.session_state["sim_users"] = []


def main():
    st.title("GeoShield — Real-time Monitoring & Simulator")
    engine, log_table, backend = init_connection()
    backend_alive = check_backend_alive(backend) if backend else False
    if engine is None:
        st.warning("Database connection not established. Check Backend/.env and DB availability.")
    if not backend_alive:
        st.warning("FastAPI backend appears unreachable at %s. Simulation will show errors until it is reachable." % backend)

    _ensure_session_state_defaults()

    tab1, tab2, tab3, tab4 = st.tabs(["System Overview", "User Traffic Simulator", "Geospatial Map Visualizer", "Privacy Analytics & Noise Charts"])

    # Tab 1 - System Overview & Live Metrics
    with tab1:
        st.header("System Overview & Live Metrics")
        metrics = fetch_metrics(limit=20)
        col1, col2, col3 = st.columns(3)
        with col1:
            st.metric("Total Registered Users", metrics["total_registered_users"] if metrics["total_registered_users"] is not None else "N/A")
        with col2:
            st.metric("Total Location Requests", metrics["total_location_requests"] if metrics["total_location_requests"] is not None else "N/A")
        with col3:
            mean_k = f"{metrics['mean_k']:.2f}" if metrics["mean_k"] is not None else "N/A"
            mean_l = f"{metrics['mean_l']:.2f}" if metrics["mean_l"] is not None else "N/A"
            mean_eps = f"{metrics['mean_epsilon']:.3f}" if metrics["mean_epsilon"] is not None else "N/A"
            st.markdown(f"**Average Privacy Parameters**\n- Mean K: {mean_k}\n- Mean L: {mean_l}\n- Mean Epsilon: {mean_eps}")

        st.subheader("Last 20 Location Transactions (Auto-refreshes every 5s)")
        df_last = metrics["last_transactions"]
        if not df_last.empty:
            # show last 20 rows in a scrollable area
            st.dataframe(df_last, use_container_width=True)
        else:
            st.info("No recent location transaction data available in the configured table (%s)." % log_table)

    # Tab 2 - User Traffic Simulator
    with tab2:
        st.header("User Traffic Simulator")
        sim_col, info_col = st.columns([2, 1])
        with sim_col:
            num_users = st.slider("Number of Simulated Users", min_value=1, max_value=50, value=5)
            interval = st.slider("Update Interval (seconds)", min_value=1, max_value=10, value=3)
            privacy_profile = st.selectbox("Privacy Level Profile", options=["Low", "Medium", "High"], index=1)
            center_lat = st.number_input("Center Latitude", value=12.9716, format="%.6f")
            center_lon = st.number_input("Center Longitude", value=77.5946, format="%.6f")

            start_btn, stop_btn = st.columns(2)
            with start_btn:
                if st.button("Start Simulation"):
                    if st.session_state.get("sim_running", False):
                        st.warning("Simulation already running.")
                    else:
                        st.session_state["sim_running"] = True
                        # spawn background thread
                        t = threading.Thread(target=run_simulator, args=(num_users, interval, privacy_profile, (center_lat, center_lon), backend), daemon=True)
                        st.session_state["sim_thread"] = t
                        t.start()
                        st.success("Simulation started.")
            with stop_btn:
                if st.button("Stop Simulation"):
                    if not st.session_state.get("sim_running", False):
                        st.info("Simulator not running.")
                    else:
                        st.session_state["sim_running"] = False
                        st.session_state["sim_thread"] = None
                        st.success("Stopping simulation...")

            st.markdown("---")
            st.write("Simulator Controls:")
            st.write(f"- Users: {num_users}  - Interval: {interval}s  - Profile: {privacy_profile}")
            st.write("Simulator posts to:", f"{backend}/protect-location")

        with info_col:
            st.subheader("Simulation Status")
            running = st.session_state.get("sim_running", False)
            st.metric("Running", "Yes" if running else "No")
            st.metric("Requests Sent", st.session_state.get("sim_requests_sent", 0))
            st.metric("Errors", st.session_state.get("sim_errors", 0))
            # show last few records from in-memory history
            st.write("Recent simulator responses (in-memory):")
            with SIM_LOCK:
                small_hist = SIM_HISTORY[-10:]
            if small_hist:
                df_hist = pd.DataFrame(small_hist).drop(columns=[c for c in ["http_status"] if "http_status" in small_hist[0].keys() and False], errors="ignore")
                st.dataframe(df_hist, height=300)
            else:
                st.info("No simulator responses captured yet.")

    # Tab 3 - Geospatial Map Visualizer
    with tab3:
        st.header("Geospatial Map Visualizer")
        map_limit = st.slider("Max points to fetch for map (DB)", min_value=100, max_value=5000, value=1000, step=100)
        m = render_map_from_db(limit=map_limit)
        st_data = st_folium(m, width="100%", height=700)
        st.caption("Red markers/lines = Real coordinates. Green markers/lines = Obfuscated/protected coordinates.")

    # Tab 4 - Privacy Analytics & Noise Charts
    with tab4:
        st.header("Privacy Analytics & Noise Charts")
        analytics = privacy_analytics(limit=5000)
        noise = analytics.get("noise_distances", [])
        if noise:
            fig_hist = px.histogram(noise, nbins=50, labels={"value": "Noise distance (meters)"}, title="Distribution of noise distances (meters)")
            st.plotly_chart(fig_hist, use_container_width=True)
        else:
            st.info("No noise distance data available (check if protected coordinates are being stored).")

        st.subheader("Privacy Parameter Distributions")
        k_counts = analytics.get("k_counts")
        l_counts = analytics.get("l_counts")
        if isinstance(k_counts, pd.Series) and not k_counts.empty:
            dfk = k_counts.reset_index()
            dfk.columns = ["k", "count"]
            fig_k = px.bar(dfk, x="k", y="count", title="K distribution")
            st.plotly_chart(fig_k, use_container_width=True)
        else:
            st.info("No K-anonymity data available.")

        if isinstance(l_counts, pd.Series) and not l_counts.empty:
            dfl = l_counts.reset_index()
            dfl.columns = ["l", "count"]
            fig_l = px.bar(dfl, x="l", y="count", title="L-diversity distribution")
            st.plotly_chart(fig_l, use_container_width=True)
        else:
            st.info("No L-diversity data available.")

    st.sidebar.header("Quick Controls")
    if st.sidebar.button("Reset simulator counters"):
        st.session_state["sim_requests_sent"] = 0
        st.session_state["sim_errors"] = 0
        with SIM_LOCK:
            SIM_HISTORY.clear()
        st.sidebar.success("Simulator counters reset.")

    st.sidebar.markdown("---")
    st.sidebar.markdown("Backend and DB status:")
    st.sidebar.write(f"- Backend reachable: {'Yes' if backend_alive else 'No'}")
    st.sidebar.write(f"- DB connected: {'Yes' if engine is not None else 'No'}")
    st.sidebar.write(f"- Log table: {log_table}")

    st.sidebar.caption("GeoShield Dashboard — Streams privacy-preserving location traffic through your FastAPI and PostGIS stack.")


if __name__ == "__main__":
    main()
