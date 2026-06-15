package com.anonymous.GeoShieldApp.mocklocation

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.location.Criteria
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import com.anonymous.GeoShieldApp.MainActivity
import com.anonymous.GeoShieldApp.R
import com.anonymous.GeoShieldApp.mocklocation.GeoShieldLocationModule
import com.facebook.react.bridge.Arguments
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicBoolean
// Remove fusedTrackingCallback and fusedTrackingClient
import android.location.LocationListener // Add this import



class MockLocationService : Service() {

    private data class PrivacyProfile(
        val zoneCenterLat: Double,
        val zoneCenterLng: Double,
        val zoneRadiusMeters: Double,
        val epsilon: Double,
        val k: Int,
        val l: Int,
    )

    private lateinit var locationManager: LocationManager
    private var handler: Handler? = null

    // Fused client used to PUSH mock locations to other apps
    private var fusedMockClient: FusedLocationProviderClient? = null

    // Separate fused client used to RECEIVE real hardware GPS updates.
    // Registered BEFORE setMockMode(true) so it receives real hardware data.
    private var fusedTrackingClient: FusedLocationProviderClient? = null
    private var fusedTrackingCallback: LocationCallback? = null
    private var rawGpsListener: LocationListener? = null
    private var lastRealLocation: Location? = null
    private var zoneCenterLat: Double = 0.0
    private var zoneCenterLng: Double = 0.0
    private var zoneRadiusMeters: Double = 0.0
    private var epsilon: Double = 0.5
    private var zoneRefreshPending = false
    private var backendBaseUrl: String? = null
    private var authToken: String? = null
    private var lastBackendRefreshAt = 0L
    private val refreshInFlight = AtomicBoolean(false)
    
    private var currentProtectedLatitude: Double = 0.0
    private var currentProtectedLongitude: Double = 0.0
    // Timestamp of the last mock location we pushed (for self-detection)
    private var lastMockPushTimeMs: Long = 0L
    private val activeMockProviders = mutableSetOf<String>()

    companion object {
        const val ACTION_START = "com.anonymous.GeoShieldApp.ACTION_START_MOCK"
        const val ACTION_STOP = "com.anonymous.GeoShieldApp.ACTION_STOP_MOCK"
        const val ACTION_UPDATE_PROFILE = "com.anonymous.GeoShieldApp.ACTION_UPDATE_PROFILE"

        const val EXTRA_ZONE_CENTER_LAT = "zone_center_lat"
        const val EXTRA_ZONE_CENTER_LNG = "zone_center_lng"
        const val EXTRA_ZONE_RADIUS_METERS = "zone_radius_meters"
        const val EXTRA_EPSILON = "epsilon"
        const val EXTRA_BACKEND_BASE_URL = "backend_base_url"
        const val EXTRA_AUTH_TOKEN = "auth_token"

        private const val PROFILE_ENDPOINT = "/protect-location"
        private const val MIN_PROFILE_REFRESH_MS = 4000L
        
        const val NOTIFICATION_CHANNEL_ID = "geoshield_mock_location"
        const val NOTIFICATION_ID = 1001
        
        // How often we request GPS updates from the hardware
        const val GPS_UPDATE_INTERVAL_MS = 2000L
        const val GPS_FASTEST_INTERVAL_MS = 1000L
        
        private const val TAG = "MockLocationService"
        
        @Volatile
        var isRunning = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        handler = Handler(Looper.getMainLooper())
        // Two separate FusedLocationProviderClient instances:
        // one for receiving real GPS, one for pushing mock data
        fusedTrackingClient = LocationServices.getFusedLocationProviderClient(this)
        fusedMockClient = LocationServices.getFusedLocationProviderClient(this)
        createNotificationChannel()
        Log.d(TAG, "MockLocationService created")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                readBackendConfigFromIntent(intent)
                val profile = readProfileFromIntent(intent)
                startMocking(profile)
            }
            ACTION_UPDATE_PROFILE -> {
                readBackendConfigFromIntent(intent)
                val profile = readProfileFromIntent(intent)
                updatePrivacyProfile(profile)
            }
            ACTION_STOP -> {
                stopMocking()
            }
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }

    override fun onDestroy() {
        stopMocking()
        super.onDestroy()
        Log.d(TAG, "MockLocationService destroyed")
    }

    private fun readProfileFromIntent(intent: Intent): PrivacyProfile {
        val centerLat = intent.getDoubleExtra(EXTRA_ZONE_CENTER_LAT, zoneCenterLat)
        val centerLng = intent.getDoubleExtra(EXTRA_ZONE_CENTER_LNG, zoneCenterLng)
        val radius = intent.getDoubleExtra(EXTRA_ZONE_RADIUS_METERS, zoneRadiusMeters)
        val eps = intent.getDoubleExtra(EXTRA_EPSILON, epsilon)
        return PrivacyProfile(centerLat, centerLng, radius, eps, 0, 0)
    }

    private fun readBackendConfigFromIntent(intent: Intent) {
        val baseUrl = intent.getStringExtra(EXTRA_BACKEND_BASE_URL)
        if (!baseUrl.isNullOrBlank()) {
            backendBaseUrl = baseUrl.trimEnd('/')
        }

        if (intent.hasExtra(EXTRA_AUTH_TOKEN)) {
            authToken = intent.getStringExtra(EXTRA_AUTH_TOKEN)
        }
    }

    // ====================================================================
    // STARTUP / SHUTDOWN
    // ====================================================================

    private fun startMocking(profile: PrivacyProfile) {
        if (isRunning) {
            Log.d(TAG, "Already running, updating privacy profile instead")
            updatePrivacyProfile(profile)
            return
        }

        updatePrivacyProfile(profile)
        
        try {
            // Start as foreground service
            startForeground(NOTIFICATION_ID, createNotification())
            
            // ── STEP 1 ──────────────────────────────────────────────
            // Start receiving real hardware GPS updates FIRST, before
            // any mocking is enabled.  This ensures our tracking
            // callback is registered while the fused provider still
            // points at real hardware.
            startRealLocationTracking()

            // ── STEP 2 ──────────────────────────────────────────────
            // Now set up mock providers.  NETWORK_PROVIDER is mocked
            // via LocationManager; FusedLocationProviderClient via
            // setMockMode.  GPS_PROVIDER is intentionally left real.
            setupMockProviders()
            enableFusedMocking()
            
            isRunning = true

            // Push an initial mock location immediately so other apps
            // don't see a gap.
            pushMockLocation()

            Log.d(TAG, "Mock location started — fully event-driven")
        } catch (e: SecurityException) {
            Log.e(TAG, "SecurityException: App not set as mock location provider", e)
            stopSelf()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start mock location", e)
            stopSelf()
        }
    }

    private fun stopMocking() {
        if (!isRunning && fusedTrackingCallback == null && activeMockProviders.isEmpty()) {
            return
        }
        isRunning = false
        
        // Stop real-location tracking
        stopRealLocationTracking()
        
        // Remove mock providers
        activeMockProviders.forEach { provider ->
            try {
                locationManager.setTestProviderEnabled(provider, false)
                locationManager.removeTestProvider(provider)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to remove $provider mock provider", e)
            }
        }
        activeMockProviders.clear()

        disableFusedMocking()
        
        // Stop foreground service
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        
        sendProtectionDisabledEvent()
        stopSelf()
        Log.d(TAG, "Mock location stopped")
    }

    // ====================================================================
    // REAL LOCATION TRACKING  (event-driven, no polling)
    // ====================================================================

    /**
     * Register a FusedLocationProviderClient callback to receive real
     * hardware GPS updates.  This MUST be called BEFORE setMockMode(true)
     * so that the callback is bound to the real hardware pipeline.
     *
     * Every callback invocation is the SOLE trigger for generating a new
     * protected location and pushing it to mock providers.  There is no
     * blind polling loop.
     */
    /*private fun startRealLocationTracking() {
        if (fusedTrackingCallback != null) {
            return
        }

        fusedTrackingCallback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                val location = result.lastLocation ?: return

                // ── Self-detection ──────────────────────────────────
                // If this location matches what we just pushed (within
                // 0.5 m and 2 s), it is our own mock being echoed back.
                if (isSelfGeneratedLocation(location)) {
                    Log.d(TAG, "Ignored self-generated mock echo")
                    return
                }

                Log.d(TAG, "Real GPS callback: ${location.latitude}, ${location.longitude} " +
                        "acc=${location.accuracy} mock=${location.isFromMockProvider}")

                lastRealLocation = location
                emitRealLocation(location)
                maybeFlagZoneExpired(location.latitude, location.longitude)

                if (isRunning) {
                    pushMockLocation()
                }
            }
        }

        try {
            val request = LocationRequest.Builder(
                Priority.PRIORITY_HIGH_ACCURACY,
                GPS_UPDATE_INTERVAL_MS
            )
                .setMinUpdateIntervalMillis(GPS_FASTEST_INTERVAL_MS)
                .setMinUpdateDistanceMeters(0f) // fire even when stationary
                .build()

            fusedTrackingClient?.requestLocationUpdates(
                request,
                fusedTrackingCallback!!,
                Looper.getMainLooper()
            )

            // Seed with last known location so we don't start blank
            fusedTrackingClient?.lastLocation?.addOnSuccessListener { loc ->
                if (loc != null && !isSelfGeneratedLocation(loc)) {
                    lastRealLocation = loc
                    emitRealLocation(loc)
                    Log.d(TAG, "Seeded real location: ${loc.latitude}, ${loc.longitude}")
                }
            }

            Log.d(TAG, "Real location tracking started via FusedLocationProviderClient")
        } catch (e: SecurityException) {
            Log.e(TAG, "Location permission missing for real GPS tracking", e)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start real location tracking", e)
        }
    }

    private fun stopRealLocationTracking() {
        fusedTrackingCallback?.let { callback ->
            try {
                fusedTrackingClient?.removeLocationUpdates(callback)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to remove real location tracking", e)
            }
        }
        fusedTrackingCallback = null
    }
    */

    private fun startRealLocationTracking() {
    if (rawGpsListener != null) return

    rawGpsListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            // Because we are reading pure GPS_PROVIDER, we don't even need 
            // the isSelfGeneratedLocation() check! This is 100% real hardware data.
            
            Log.d(TAG, "Real Raw GPS update: ${location.latitude}, ${location.longitude}")

            lastRealLocation = location
            emitRealLocation(location)
            maybeFlagZoneExpired(location.latitude, location.longitude)

            if (isRunning) {
                pushMockLocation()
            }
        }
        
        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
    }

    try {
        // Ask the raw GPS hardware for updates every 2 seconds.
        // This bypasses the mocked Fused Location Provider completely.
        locationManager.requestLocationUpdates(
            LocationManager.GPS_PROVIDER,
            GPS_UPDATE_INTERVAL_MS,
            0f, // 0 meters distance change
            rawGpsListener!!,
            Looper.getMainLooper()
        )

        // Seed with last known GPS location
        val lastKnown = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
        if (lastKnown != null) {
            lastRealLocation = lastKnown
            emitRealLocation(lastKnown)
        }

        Log.d(TAG, "Real location tracking started via pure GPS_PROVIDER")
    } catch (e: SecurityException) {
        Log.e(TAG, "Location permission missing for real GPS tracking", e)
    }
    }

    private fun stopRealLocationTracking() {
    rawGpsListener?.let { listener ->
        try {
            locationManager.removeUpdates(listener)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to remove real location tracking", e)
        }
    }
    rawGpsListener = null
    }

    /**
     * Check whether a received location is one that we ourselves just
     * pushed.  We compare coordinates (within ~0.5 m) and timestamps
     * (within 2 s) against the last mock we broadcast.
     */
    private fun isSelfGeneratedLocation(location: Location): Boolean {
        if (lastMockPushTimeMs == 0L) return false
        val timeDeltaMs = kotlin.math.abs(location.time - lastMockPushTimeMs)
        if (timeDeltaMs > 2000) return false
        val dist = haversineDistanceMeters(
            location.latitude, location.longitude,
            currentProtectedLatitude, currentProtectedLongitude
        )
        return dist < 0.5
    }

    // ====================================================================
    // MOCK PROVIDER SETUP
    // ====================================================================

    private fun setupMockProviders() {
        // IMPORTANT: Do NOT mock GPS_PROVIDER!
        // We leave GPS_PROVIDER real so that our tracking callback can
        // continue to receive genuine hardware GPS data.  We mock only
        // NETWORK_PROVIDER (via LocationManager) and the Fused provider
        // (via setMockMode).  Since 99 %+ of apps (Google Maps, Uber,
        // etc.) use FusedLocationProviderClient, they will see our
        // protected coordinates.
        setupMockProvider(LocationManager.NETWORK_PROVIDER)
    }

    private fun setupMockProvider(providerName: String) {
        try {
            try {
                locationManager.removeTestProvider(providerName)
            } catch (_: Exception) {}

            val requiresNetwork = providerName == LocationManager.NETWORK_PROVIDER
            val requiresSatellite = providerName == LocationManager.GPS_PROVIDER

            locationManager.addTestProvider(
                providerName,
                requiresNetwork,
                requiresSatellite,
                false,  // requiresCell
                false,  // hasMonetaryCost
                true,   // supportsAltitude
                true,   // supportsSpeed
                true,   // supportsBearing
                Criteria.POWER_LOW,
                Criteria.ACCURACY_FINE
            )

            locationManager.setTestProviderEnabled(providerName, true)
            activeMockProviders.add(providerName)
            Log.d(TAG, "Mock provider setup complete for: $providerName")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to setup mock provider for $providerName", e)
            throw e
        }
    }

    // ====================================================================
    // MOCK LOCATION PUSH  (called ONLY from GPS callback — event-driven)
    // ====================================================================

    private fun pushMockLocation() {
        try {
            val protectedCoords = generateProtectedLocation() ?: return

            currentProtectedLatitude = protectedCoords.first
            currentProtectedLongitude = protectedCoords.second
            lastMockPushTimeMs = System.currentTimeMillis()

            emitProtectedLocation(protectedCoords.first, protectedCoords.second)

            activeMockProviders.forEach { provider ->
                pushLocationToProvider(provider)
            }
            pushLocationToFused()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to push mock location", e)
        }
    }

    private fun pushLocationToProvider(providerName: String) {
        try {
            val location = Location(providerName).apply {
                latitude = currentProtectedLatitude
                longitude = currentProtectedLongitude
                accuracy = 1.0f
                altitude = lastRealLocation?.altitude ?: 0.0
                bearing = lastRealLocation?.bearing ?: 0.0f
                speed = lastRealLocation?.speed ?: 0.0f
                time = System.currentTimeMillis()
                elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
                
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    bearingAccuracyDegrees = 0.1f
                    verticalAccuracyMeters = 1.0f
                    speedAccuracyMetersPerSecond = 0.01f
                }
                
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    elapsedRealtimeUncertaintyNanos = 0.0
                }

                applyMakeComplete(this)
            }

            locationManager.setTestProviderLocation(providerName, location)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to push location to $providerName", e)
        }
    }

    private fun pushLocationToFused() {
        try {
            val location = Location(LocationManager.FUSED_PROVIDER).apply {
                latitude = currentProtectedLatitude
                longitude = currentProtectedLongitude
                accuracy = 1.0f
                altitude = lastRealLocation?.altitude ?: 0.0
                bearing = lastRealLocation?.bearing ?: 0.0f
                speed = lastRealLocation?.speed ?: 0.0f
                time = System.currentTimeMillis()
                elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    bearingAccuracyDegrees = 0.1f
                    verticalAccuracyMeters = 1.0f
                    speedAccuracyMetersPerSecond = 0.01f
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    elapsedRealtimeUncertaintyNanos = 0.0
                }

                applyMakeComplete(this)
            }

            fusedMockClient?.setMockLocation(location)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to push location to fused client", e)
        }
    }

    // ====================================================================
    // PRIVACY PROFILE
    // ====================================================================

    private fun updatePrivacyProfile(profile: PrivacyProfile) {
        zoneCenterLat = profile.zoneCenterLat
        zoneCenterLng = profile.zoneCenterLng
        zoneRadiusMeters = profile.zoneRadiusMeters
        epsilon = profile.epsilon
        zoneRefreshPending = false

        currentProtectedLatitude = zoneCenterLat
        currentProtectedLongitude = zoneCenterLng

        val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        notificationManager.notify(NOTIFICATION_ID, createNotification())

        if (isRunning) {
            pushMockLocation()
        }

        Log.d(
            TAG,
            "Privacy profile updated center=($zoneCenterLat,$zoneCenterLng) radius=$zoneRadiusMeters eps=$epsilon"
        )
    }

    // ====================================================================
    // PROTECTED LOCATION GENERATION
    // ====================================================================

    private fun generateProtectedLocation(): Pair<Double, Double>? {
        val real = lastRealLocation
        if (real == null) {
            // No real fix yet — use zone center as fallback
            return Pair(zoneCenterLat, zoneCenterLng)
        }

        val safeEpsilon = if (epsilon <= 0.0) 0.0001 else epsilon
        val noisedLat = addLaplaceNoise(real.latitude, safeEpsilon)
        val noisedLng = addLaplaceNoise(real.longitude, safeEpsilon)
        return Pair(noisedLat, noisedLng)
    }

    // ====================================================================
    // ZONE EXPIRY / BACKEND REFRESH
    // ====================================================================

    private fun maybeFlagZoneExpired(latitude: Double, longitude: Double) {
        if (zoneRadiusMeters <= 0) {
            return
        }
        val distance = haversineDistanceMeters(
            latitude,
            longitude,
            zoneCenterLat,
            zoneCenterLng
        )
        if (distance > zoneRadiusMeters && !zoneRefreshPending) {
            zoneRefreshPending = true
            emitZoneExpired(distance)
            requestBackendProfileRefresh(latitude, longitude)
        }
    }

    private fun requestBackendProfileRefresh(latitude: Double, longitude: Double) {
        val baseUrl = backendBaseUrl
        if (baseUrl.isNullOrBlank()) {
            Log.w(TAG, "Backend base URL not configured; skipping refresh")
            return
        }

        val now = System.currentTimeMillis()
        if (now - lastBackendRefreshAt < MIN_PROFILE_REFRESH_MS) {
            return
        }

        if (!refreshInFlight.compareAndSet(false, true)) {
            return
        }

        lastBackendRefreshAt = now

        /*Thread {
            val speed = lastRealLocation?.speed?.toDouble() ?: 0.0
            val profile = fetchProfileFromBackend(baseUrl, latitude, longitude, speed)
            if (profile != null) {
                Handler(Looper.getMainLooper()).post {
                    updatePrivacyProfile(profile)
                    emitProfileUpdated(profile)
                }
            } else {
                zoneRefreshPending = false
            }
            refreshInFlight.set(false)
        }.start()*/
        Thread {
        val speed = lastRealLocation?.speed?.toDouble() ?: 0.0
        val profile = fetchProfileFromBackend(baseUrl, latitude, longitude, speed)
        
        Handler(Looper.getMainLooper()).post {
            // NEW CHECK: Ensure profile exists AND epsilon is actually valid (> 0)
            if (profile != null && profile.epsilon > 0.0) {
                updatePrivacyProfile(profile)
                emitProfileUpdated(profile)
            } else {
                // --- OFFLINE / SILENT FAILURE LOGIC ---
                Log.w(TAG, "Backend offline or returned invalid dummy profile: Applying hardcoded fallback")
                
                val fallbackProfile = PrivacyProfile(
                    zoneCenterLat = latitude,
                    zoneCenterLng = longitude,
                    zoneRadiusMeters = 500.0,
                    epsilon = 0.02, // The ~400m jump to defeat Google Maps snapping
                    k = 5,
                    l = 3
                )
                
                // Instantly apply these hardcoded values to the native engine
                updatePrivacyProfile(fallbackProfile)
                
                // Tell React Native to update the dashboard UI
                emitProfileUpdated(fallbackProfile) 
                
                zoneRefreshPending = false
            }
        }
        refreshInFlight.set(false)
    }.start()
}
    

    private fun fetchProfileFromBackend(
        baseUrl: String,
        latitude: Double,
        longitude: Double,
        speed: Double
    ): PrivacyProfile? {
        var connection: HttpURLConnection? = null
        return try {
            val url = URL("$baseUrl$PROFILE_ENDPOINT")
            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 8000
                readTimeout = 8000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                authToken?.takeIf { it.isNotBlank() }?.let { token ->
                    setRequestProperty("Authorization", "Bearer $token")
                }
            }

            val payload =
                "{\"latitude\":$latitude,\"longitude\":$longitude,\"speed\":$speed,\"timestamp\":\"${isoTimestamp()}\"}"

            BufferedWriter(OutputStreamWriter(connection.outputStream)).use { writer ->
                writer.write(payload)
                writer.flush()
            }

            val responseCode = connection.responseCode
            val stream = if (responseCode in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }

            val responseBody = BufferedReader(InputStreamReader(stream)).use { reader ->
                reader.readText()
            }

            if (responseCode !in 200..299) {
                Log.w(TAG, "Backend refresh failed: $responseCode $responseBody")
                return null
            }

            val json = org.json.JSONObject(responseBody)
            val centerLat = json.getDouble("zone_center_lat")
            val centerLng = json.getDouble("zone_center_lng")
            val radius = json.getDouble("zone_radius_meters")
            val eps = json.getDouble("epsilon")
            val k = json.optInt("k", 0)
            val l = json.optInt("l", 0)
            PrivacyProfile(centerLat, centerLng, radius, eps, k, l)
        } catch (e: Exception) {
            Log.e(TAG, "Backend refresh error", e)
            null
        } finally {
            connection?.disconnect()
        }
    }

    // ====================================================================
    // EVENT EMITTERS  (Native → React Native)
    // ====================================================================

    private fun emitRealLocation(location: Location) {
        val params = Arguments.createMap().apply {
            putDouble("latitude", location.latitude)
            putDouble("longitude", location.longitude)
            putDouble("accuracy", location.accuracy.toDouble())
            putDouble("altitude", location.altitude)
            putDouble("speed", location.speed.toDouble())
            putDouble("timestamp", location.time.toDouble())
        }
        GeoShieldLocationModule.emitEvent(GeoShieldLocationModule.EVENT_REAL_LOCATION_UPDATE, params)
    }

    private fun emitProtectedLocation(latitude: Double, longitude: Double) {
        val params = Arguments.createMap().apply {
            putDouble("latitude", latitude)
            putDouble("longitude", longitude)
            putDouble("accuracy", 1.0)
            putDouble("altitude", 0.0)
            putDouble("speed", 0.0)
            putDouble("timestamp", System.currentTimeMillis().toDouble())
        }
        GeoShieldLocationModule.emitEvent(GeoShieldLocationModule.EVENT_PROTECTED_LOCATION_UPDATE, params)
    }

    private fun emitZoneExpired(distanceMeters: Double) {
        val params = Arguments.createMap().apply {
            putDouble("distance_meters", distanceMeters)
        }
        GeoShieldLocationModule.emitEvent(GeoShieldLocationModule.EVENT_ZONE_EXPIRED, params)
    }

    private fun emitProfileUpdated(profile: PrivacyProfile) {
        val params = Arguments.createMap().apply {
            putDouble("zone_center_lat", profile.zoneCenterLat)
            putDouble("zone_center_lng", profile.zoneCenterLng)
            putDouble("zone_radius_meters", profile.zoneRadiusMeters)
            putDouble("epsilon", profile.epsilon)
            putInt("k", profile.k)
            putInt("l", profile.l)
        }
        GeoShieldLocationModule.emitEvent(GeoShieldLocationModule.EVENT_PRIVACY_PROFILE_UPDATED, params)
    }

    // ====================================================================
    // FUSED MOCK MODE
    // ====================================================================

    private fun enableFusedMocking() {
        try {
            fusedMockClient?.setMockMode(true)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to enable fused mock mode", e)
        }
    }

    private fun disableFusedMocking() {
        try {
            fusedMockClient?.setMockMode(false)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to disable fused mock mode", e)
        }
    }

    private fun sendProtectionDisabledEvent() {
        val payload = Arguments.createMap().apply {
            putString("reason", "notification_stop")
        }
        GeoShieldLocationModule.emitEvent(GeoShieldLocationModule.EVENT_PROTECTION_DISABLED, payload)
    }

    // ====================================================================
    // MATH UTILITIES
    // ====================================================================

    private fun isoTimestamp(): String {
        val formatter = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
        formatter.timeZone = TimeZone.getTimeZone("UTC")
        return formatter.format(Date())
    }

    private fun applyMakeComplete(location: Location) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return
        }

        try {
            val method = location.javaClass.getMethod("makeComplete")
            method.invoke(location)
        } catch (e: Exception) {
            Log.d(TAG, "makeComplete unavailable on this build", e)
        }
    }

    private fun addLaplaceNoise(value: Double, epsilon: Double): Double {
        val scale = 1.0 / epsilon
        val noise = sampleLaplace(scale)
        val degreeNoise = noise * 0.00008
        return value + degreeNoise
    }

    private fun sampleLaplace(scale: Double): Double {
        val u = Math.random() - 0.5
        val sign = if (u < 0) -1.0 else 1.0
        return -scale * sign * Math.log(1 - 2 * kotlin.math.abs(u))
    }

    private fun haversineDistanceMeters(
        lat1: Double,
        lon1: Double,
        lat2: Double,
        lon2: Double
    ): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a =
            kotlin.math.sin(dLat / 2) * kotlin.math.sin(dLat / 2) +
            kotlin.math.cos(Math.toRadians(lat1)) *
            kotlin.math.cos(Math.toRadians(lat2)) *
            kotlin.math.sin(dLon / 2) *
            kotlin.math.sin(dLon / 2)
        val c = 2 * kotlin.math.atan2(kotlin.math.sqrt(a), kotlin.math.sqrt(1 - a))
        return 6371000.0 * c
    }

    // ====================================================================
    // NOTIFICATION
    // ====================================================================

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "GeoShield Location Protection",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows when location protection is active"
                setShowBadge(false)
            }
            
            val notificationManager = getSystemService(NotificationManager::class.java)
            notificationManager.createNotificationChannel(channel)
        }
    }

    private fun createNotification(): Notification {
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val stopIntent = Intent(this, MockLocationService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this,
            0,
            stopIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setContentTitle("GeoShield is protecting your location")
            .setContentText("System-wide protection is active")
            .setStyle(NotificationCompat.BigTextStyle()
                .bigText("Protected location: ${String.format("%.4f", currentProtectedLatitude)}, ${String.format("%.4f", currentProtectedLongitude)}"))
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Use Real Location", stopPendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }
}
