# GeoShield - Privacy-Preserving Location Middleware

GeoShield is a mobile application that protects user location privacy using advanced privacy-preserving techniques including **K-Anonymity**, **L-Diversity**, and **Differential Privacy (Laplace Mechanism)**. The app provides system-wide location spoofing, making all other apps on the device see the protected location instead of the real one.

## Features

- **Real-time Location Protection**: Automatically calculates and applies privacy-preserving transformations to your GPS coordinates
- **System-Wide Mock Location**: Other apps (Google Maps, Uber, etc.) see the protected location
- **ML-Powered Privacy Parameters**: Uses a trained RandomForest model to dynamically predict optimal K, L, and Epsilon values based on context
- **Offline Fallback**: Works without backend using local privacy algorithms
- **OpenStreetMap Integration**: Free map display without API keys

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        GeoShield App                            │
│                    (React Native / Expo)                        │
├─────────────────────────────────────────────────────────────────┤
│  Real GPS ──► Privacy Engine ──► Protected Location             │
│                    │                      │                     │
│                    ▼                      ▼                     │
│              Backend API            Mock Location               │
│           (if available)          (for other apps)              │
└─────────────────────────────────────────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Backend Server                              │
│                  (FastAPI + Python)                             │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ ML Model    │  │ K-Anonymity │  │ Laplace Mechanism       │  │
│  │ (RandomForest)│ │ Clustering  │  │ (Differential Privacy)  │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│                           │                                     │
│                           ▼                                     │
│                    PostgreSQL + PostGIS                         │
└─────────────────────────────────────────────────────────────────┘
```

## Privacy Techniques

| Technique | Description |
|-----------|-------------|
| **K-Anonymity** | Groups user with K nearest users, uses cluster centroid |
| **L-Diversity** | Ensures at least L distinct POI categories near protected location |
| **Differential Privacy** | Adds calibrated Laplace noise based on epsilon parameter |

## Project Structure

```
Mini_proj/
├── Backend/                    # Python FastAPI backend
│   ├── app/
│   │   ├── api/               # API routes
│   │   ├── services/          # Privacy engine, density service
│   │   ├── ml/                # ML model and training
│   │   ├── utils/             # Laplace mechanism
│   │   └── main.py            # FastAPI entry point
│   └── requirements.txt
│
├── GeoShieldApp/              # React Native mobile app
│   ├── src/
│   │   ├── screens/           # App screens
│   │   ├── components/        # UI components
│   │   ├── native/            # Native modules (mock location)
│   │   ├── api/               # Backend API client
│   │   └── store/             # Zustand state management
│   ├── android/               # Android native code
│   └── package.json
│
└── README.md
```

---

## Prerequisites

- **Node.js** v18+ 
- **Python** 3.10+
- **Android Studio** (for Android development)
- **PostgreSQL** with PostGIS extension (for full backend features)
- **JDK 17** (for Android builds)

---

## Backend Setup

### 1. Navigate to Backend Directory

```bash
cd Backend
```

### 2. Create Virtual Environment

```bash
python -m venv venv

# Windows
venv\Scripts\activate

# Linux/Mac
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

Create a `.env` file in the `Backend` directory:

```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=postgres
DATABASE_PASSWORD=your_password
DATABASE_NAME=geoshield
```

> **Note**: The backend can run without PostgreSQL but will have limited functionality (no K-anonymity clustering or L-diversity checks).

### 5. Run the Backend Server

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

The backend will be available at `http://localhost:8000`

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/protect-location` | POST | Get protected location |

### Example Request

```bash
curl -X POST http://localhost:8000/protect-location \
  -H "Content-Type: application/json" \
  -d '{
    "latitude": 12.9716,
    "longitude": 77.5946,
    "speed": 0,
    "timestamp": "2024-01-01T12:00:00Z"
  }'
```

---

## Frontend Setup (React Native App)

### 1. Navigate to App Directory

```bash
cd GeoShieldApp
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Backend URL

Edit `src/api/config.ts` and update the IP address to match your computer's local IP:

```typescript
const PHYSICAL_DEVICE_IP = '192.168.1.100';  // Your computer's WiFi IP
```

To find your IP:
- **Windows**: Run `ipconfig` in Command Prompt
- **Linux/Mac**: Run `ifconfig` or `ip addr`

### 4. Run on Android

```bash
# Development build
npx expo run:android

# Or start Metro bundler separately
npx expo start
```

### 5. Build Release APK

```bash
npx expo run:android --variant release
```

The APK will be at: `android/app/build/outputs/apk/release/app-release.apk`

---

## Mock Location Setup (Android)

To make other apps see the protected location:

### 1. Enable Developer Options

- Go to **Settings** → **About Phone**
- Tap **Build Number** 7 times
- Developer Options is now enabled

### 2. Select Mock Location App

- Go to **Settings** → **Developer Options**
- Find **Select mock location app**
- Choose **GeoShieldApp**

### 3. Enable in App

- Open GeoShield
- Go to **Settings** → **Mock Location Setup**
- Follow the setup wizard

---

## Running Both Together

### Terminal 1 - Backend

```bash
cd Backend
source venv/bin/activate  # or venv\Scripts\activate on Windows
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Terminal 2 - Frontend

```bash
cd GeoShieldApp
npx expo run:android
```

### Verify Connection

- App should show **"Connected"** status (green dot)
- If it shows **"Offline"**, check:
  - Backend is running
  - Correct IP in `config.ts`
  - Phone and computer on same WiFi network
  - Firewall not blocking port 8000

---

## Tech Stack

### Frontend
- React Native + Expo
- TypeScript
- Zustand (state management)
- React Navigation
- OpenStreetMap + Leaflet (maps)

### Backend
- FastAPI (Python)
- SQLAlchemy + GeoAlchemy2
- PostgreSQL + PostGIS
- scikit-learn (ML model)
- NumPy / Pandas

### Native Modules
- Custom Kotlin module for mock location
- Direct GPS provider access (bypasses mock for internal use)

---

## Troubleshooting

### App crashes on launch
- Run `npx expo run:android` to rebuild with native changes

### Backend not reachable
- Ensure backend is running with `--host 0.0.0.0`
- Check firewall settings
- Verify IP address in `config.ts`

### Mock location not working
- Ensure Developer Options is enabled
- Select GeoShieldApp as mock location app
- Some apps detect mock locations - this is a limitation

### Map not loading
- Check internet connection (OpenStreetMap requires internet)
- WebView may need to be installed: `npx expo install react-native-webview`

---

## Future Enhancements

- [ ] iOS support
- [ ] Background location protection
- [ ] Geofencing for automatic protection zones
- [ ] Cloud backend deployment
- [ ] Location history and analytics

---

## License

This project is for educational purposes.

---

## Contributors

- Built as a Mini Project for demonstrating privacy-preserving location techniques
