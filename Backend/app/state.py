"""
In-memory shared state for the GeoShield backend.

Uses a thread-safe deque to hold the last 10 privacy pipeline results
for the Streamlit admin dashboard to poll — avoids persisting sensitive
real GPS coordinates to PostgreSQL.
"""

from collections import deque

live_monitor_queue: deque = deque(maxlen=10)
