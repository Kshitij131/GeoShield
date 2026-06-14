package com.anonymous.GeoShieldApp.mocklocation

import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.WritableMap
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule
import android.provider.Settings
import android.app.AppOpsManager
import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.location.LocationListener
import android.os.Bundle
import android.os.Looper
import android.os.Handler
import android.Manifest
import android.content.pm.PackageManager
import android.util.Log
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference

class GeoShieldLocationModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    init {
        setReactContext(reactContext)
    }

    private var lastRealLocation: Location? = null
    private var gpsLocationListener: LocationListener? = null
    private var locationManager: LocationManager? = null
    private var listenerCount = 0

    override fun getName(): String {
        return "GeoShieldLocation"
    }

    // Required for NativeEventEmitter
    @ReactMethod
    fun addListener(eventName: String) {
        listenerCount++
    }

    // Required for NativeEventEmitter
    @ReactMethod
    fun removeListeners(count: Int) {
        listenerCount -= count
        if (listenerCount < 0) listenerCount = 0
    }

    /**
     * Start listening to real GPS location (bypasses mock location)
     * This reads directly from GPS_PROVIDER, not the fused/mock provider
     */
    @ReactMethod
    fun startRealGpsListener(promise: Promise) {
        try {
            val context = reactApplicationContext
            
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) 
                != PackageManager.PERMISSION_GRANTED) {
                promise.reject("PERMISSION_DENIED", "Location permission not granted")
                return
            }

            locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

            // Remove existing listener if any
            gpsLocationListener?.let { locationManager?.removeUpdates(it) }

            gpsLocationListener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    val isGpsProvider = location.provider == LocationManager.GPS_PROVIDER
                    val isMock = location.isFromMockProvider
                    if (isGpsProvider || !isMock) {
                        lastRealLocation = location

                        val params = Arguments.createMap().apply {
                            putDouble("latitude", location.latitude)
                            putDouble("longitude", location.longitude)
                            putDouble("accuracy", location.accuracy.toDouble())
                            putDouble("altitude", location.altitude)
                            putDouble("speed", location.speed.toDouble())
                            putDouble("timestamp", location.time.toDouble())
                        }
                        sendEvent(EVENT_REAL_LOCATION_UPDATE, params)
                    } else {
                        Log.d(TAG, "Ignored mock location update from provider=${location.provider}")
                    }
                }

                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                override fun onProviderEnabled(provider: String) {}
                override fun onProviderDisabled(provider: String) {}
            }

            // Request updates from GPS_PROVIDER directly (not fused)
            // Use 0f distance filter so updates fire even when stationary
            Handler(Looper.getMainLooper()).post {
                try {
                    locationManager?.requestLocationUpdates(
                        LocationManager.GPS_PROVIDER,
                        1000L, // 1 second
                        0f,    // 0 meters — fire even when stationary
                        gpsLocationListener!!,
                        Looper.getMainLooper()
                    )

                    // Immediately emit last known GPS location so JS doesn't have to wait
                    // for the first onLocationChanged callback
                    try {
                        val lastKnown = locationManager?.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                        if (lastKnown != null && !lastKnown.isFromMockProvider) {
                            lastRealLocation = lastKnown
                            val params = Arguments.createMap().apply {
                                putDouble("latitude", lastKnown.latitude)
                                putDouble("longitude", lastKnown.longitude)
                                putDouble("accuracy", lastKnown.accuracy.toDouble())
                                putDouble("altitude", lastKnown.altitude)
                                putDouble("speed", lastKnown.speed.toDouble())
                                putDouble("timestamp", lastKnown.time.toDouble())
                            }
                            sendEvent(EVENT_REAL_LOCATION_UPDATE, params)
                        }
                    } catch (e: Exception) {
                        Log.d(TAG, "No last known GPS location available: ${e.message}")
                    }

                    promise.resolve(true)
                } catch (e: Exception) {
                    promise.reject("GPS_ERROR", "Failed to start GPS listener: ${e.message}")
                }
            }
        } catch (e: Exception) {
            promise.reject("START_ERROR", "Failed to start real GPS listener: ${e.message}")
        }
    }

    /**
     * Stop listening to real GPS location
     */
    @ReactMethod
    fun stopRealGpsListener(promise: Promise) {
        try {
            gpsLocationListener?.let { 
                locationManager?.removeUpdates(it) 
            }
            gpsLocationListener = null
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_ERROR", "Failed to stop GPS listener: ${e.message}")
        }
    }

    /**
     * Get the last known real GPS location (not mock)
     */
    @ReactMethod
    fun getLastRealLocation(promise: Promise) {
        try {
            val context = reactApplicationContext
            
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) 
                != PackageManager.PERMISSION_GRANTED) {
                promise.reject("PERMISSION_DENIED", "Location permission not granted")
                return
            }

            // First check our cached real location
            lastRealLocation?.let { location ->
                val result = Arguments.createMap().apply {
                    putDouble("latitude", location.latitude)
                    putDouble("longitude", location.longitude)
                    putDouble("accuracy", location.accuracy.toDouble())
                    putDouble("altitude", location.altitude)
                    putDouble("speed", location.speed.toDouble())
                    putDouble("timestamp", location.time.toDouble())
                }
                promise.resolve(result)
                return
            }

            // Fallback: try to get last known from GPS provider
            val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val lastKnown = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
            
            if (lastKnown != null && (lastKnown.provider == LocationManager.GPS_PROVIDER || !lastKnown.isFromMockProvider)) {
                val result = Arguments.createMap().apply {
                    putDouble("latitude", lastKnown.latitude)
                    putDouble("longitude", lastKnown.longitude)
                    putDouble("accuracy", lastKnown.accuracy.toDouble())
                    putDouble("altitude", lastKnown.altitude)
                    putDouble("speed", lastKnown.speed.toDouble())
                    putDouble("timestamp", lastKnown.time.toDouble())
                }
                promise.resolve(result)
            } else {
                promise.resolve(null)
            }
        } catch (e: Exception) {
            promise.reject("GET_ERROR", "Failed to get real location: ${e.message}")
        }
    }

    /**
     * Start protection service with the cached privacy profile
     */
    @ReactMethod
    fun startProtectionService(
        zoneCenterLat: Double,
        zoneCenterLng: Double,
        zoneRadiusMeters: Double,
        epsilon: Double,
        backendBaseUrl: String,
        authToken: String?,
        promise: Promise
    ) {
        try {
            val context = reactApplicationContext
            
            // Check if app is set as mock location provider
            if (!isMockLocationEnabled(context)) {
                promise.reject("MOCK_LOCATION_NOT_ENABLED", 
                    "App is not set as mock location provider. Please enable it in Developer Options.")
                return
            }

            val intent = Intent(context, MockLocationService::class.java).apply {
                action = MockLocationService.ACTION_START
                putExtra(MockLocationService.EXTRA_ZONE_CENTER_LAT, zoneCenterLat)
                putExtra(MockLocationService.EXTRA_ZONE_CENTER_LNG, zoneCenterLng)
                putExtra(MockLocationService.EXTRA_ZONE_RADIUS_METERS, zoneRadiusMeters)
                putExtra(MockLocationService.EXTRA_EPSILON, epsilon)
                putExtra(MockLocationService.EXTRA_BACKEND_BASE_URL, backendBaseUrl)
                putExtra(MockLocationService.EXTRA_AUTH_TOKEN, authToken)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }

            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("START_ERROR", "Failed to start protection service: ${e.message}")
        }
    }

    /**
     * Update privacy profile while service is running
     */
    @ReactMethod
    fun updatePrivacyProfile(
        zoneCenterLat: Double,
        zoneCenterLng: Double,
        zoneRadiusMeters: Double,
        epsilon: Double,
        promise: Promise
    ) {
        try {
            val context = reactApplicationContext

            val intent = Intent(context, MockLocationService::class.java).apply {
                action = MockLocationService.ACTION_UPDATE_PROFILE
                putExtra(MockLocationService.EXTRA_ZONE_CENTER_LAT, zoneCenterLat)
                putExtra(MockLocationService.EXTRA_ZONE_CENTER_LNG, zoneCenterLng)
                putExtra(MockLocationService.EXTRA_ZONE_RADIUS_METERS, zoneRadiusMeters)
                putExtra(MockLocationService.EXTRA_EPSILON, epsilon)
            }

            context.startService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("UPDATE_ERROR", "Failed to update privacy profile: ${e.message}")
        }
    }

    /**
     * Stop protection service
     */
    @ReactMethod
    fun stopProtectionService(promise: Promise) {
        try {
            val context = reactApplicationContext

            val intent = Intent(context, MockLocationService::class.java).apply {
                action = MockLocationService.ACTION_STOP
            }

            context.startService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_ERROR", "Failed to stop protection service: ${e.message}")
        }
    }

    /**
     * Check if the app is set as the mock location provider
     */
    @ReactMethod
    fun isMockLocationAppEnabled(promise: Promise) {
        try {
            val context = reactApplicationContext
            val enabled = isMockLocationEnabled(context)
            promise.resolve(enabled)
        } catch (e: Exception) {
            promise.reject("CHECK_ERROR", "Failed to check mock location status: ${e.message}")
        }
    }

    /**
     * Check if mock location service is currently running
     */
    @ReactMethod
    fun isServiceRunning(promise: Promise) {
        try {
            promise.resolve(MockLocationService.isRunning)
        } catch (e: Exception) {
            promise.reject("CHECK_ERROR", "Failed to check service status: ${e.message}")
        }
    }

    /**
     * Open Developer Options settings
     */
    @ReactMethod
    fun openDeveloperOptions(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", "Failed to open developer options: ${e.message}")
        }
    }

    /**
     * Check if Developer Options is enabled on the device
     */
    @ReactMethod
    fun isDeveloperOptionsEnabled(promise: Promise) {
        try {
            val context = reactApplicationContext
            val devOptionsEnabled = Settings.Secure.getInt(
                context.contentResolver,
                Settings.Global.DEVELOPMENT_SETTINGS_ENABLED,
                0
            ) != 0
            promise.resolve(devOptionsEnabled)
        } catch (e: Exception) {
            promise.reject("CHECK_ERROR", "Failed to check developer options: ${e.message}")
        }
    }

    /**
     * Internal check for mock location app status
     */
    private fun isMockLocationEnabled(context: Context): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
                val mode = appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_MOCK_LOCATION,
                    android.os.Process.myUid(),
                    context.packageName
                )
                mode == AppOpsManager.MODE_ALLOWED
            } else {
                // For older versions, check if mock location setting is enabled
                Settings.Secure.getString(
                    context.contentResolver,
                    "mock_location"
                ) != "0"
            }
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Send event to React Native
     */
    private fun sendEvent(eventName: String, params: WritableMap?) {
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }

    companion object {
        private var reactContextRef: WeakReference<ReactApplicationContext>? = null

        @JvmStatic
        fun setReactContext(context: ReactApplicationContext) {
            reactContextRef = WeakReference(context)
        }

        @JvmStatic
        fun emitEvent(eventName: String, params: WritableMap? = null) {
            val context = reactContextRef?.get() ?: return
            context
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(eventName, params)
        }

        const val EVENT_MOCK_LOCATION_ERROR = "MockLocationError"
        const val EVENT_MOCK_LOCATION_STARTED = "MockLocationStarted"
        const val EVENT_MOCK_LOCATION_STOPPED = "MockLocationStopped"
        const val EVENT_REAL_LOCATION_UPDATE = "RealLocationUpdate"
        const val EVENT_PROTECTED_LOCATION_UPDATE = "ProtectedLocationUpdate"
        const val EVENT_ZONE_EXPIRED = "PrivacyZoneExpired"
        const val EVENT_PRIVACY_PROFILE_UPDATED = "PrivacyProfileUpdated"
        const val EVENT_PROTECTION_DISABLED = "ProtectionDisabled"
        private const val TAG = "GeoShieldLocation"
    }
}
