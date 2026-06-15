import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing, layout } from '../theme/spacing';
import { globalStyles } from '../theme/globalStyles';
import { PrivacyStatusCard } from '../components/PrivacyStatusCard';
import { LocationInfoCard } from '../components/LocationInfoCard';
import { PrivacyParameterCard } from '../components/PrivacyParameterCard';
import { OSMMapView } from '../components/OSMMapView';
import { useLocationStore } from '../store/useLocationStore';
import { useMockLocation } from '../native/useMockLocation';
import MockLocationModule, { PrivacyProfileParams } from '../native/MockLocationModule';
import { checkHealth, getApiBaseUrl } from '../api/privacyService';
import { createPrivacyZoneManager, PrivacyProfile } from '../services/privacyZoneManager';

export default function DashboardScreen() {
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoggedBackendError = useRef(false);
  const lastUpdateRef = useRef(0);
  const updateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ignoreFusedLocationUntil = useRef(0);
  // Guard: prevents concurrent/repeated toggleProtection calls (fixes log spam)
  const isTogglingRef = useRef(false);
  // Stable ref so ProtectionDisabledListener never needs to remount when toggle changes
  const toggleProtectionRef = useRef<(enabled: boolean) => Promise<void>>(
    async () => { }
  );
  const NORMAL_LOCATION_UPDATE_INTERVAL_MS = 5000;
  const MOCK_LOCATION_UPDATE_INTERVAL_MS = 1000;

  const {
    realLocation,
    protectedLocation,
    privacyMetrics,
    privacyMode,
    setRealLocation,
    setProtectedLocation,
    setPrivacyMetrics,
    clearProtectedLocation,
    setPrivacyMode,
    logsEnabled,
    addActivityLog,
  } = useLocationStore();

  const isProtected = privacyMode === 'protected';
  const zoneManagerRef = useRef(createPrivacyZoneManager());
  const lastProfileRef = useRef<PrivacyProfile | null>(null);
  const lastMetricsRef = useRef<{ k: number; l: number; epsilon: number } | null>(null);
  const backendBaseUrl = useRef(getApiBaseUrl());

  // Mock location hook for system-wide location spoofing
  const {
    isSetupComplete: isMockLocationSetup,
    isRunning: isMockLocationRunning,
    startProtectionService,
    updatePrivacyProfile,
    stopProtectionService,
  } = useMockLocation();

  const recordActivity = useCallback((protectedMode: boolean) => {
    if (!logsEnabled) {
      return;
    }

    const label = protectedMode ? 'Protected Apps' : 'Exact Location';
    addActivityLog({
      appName: label,
      iconName: protectedMode ? 'shield-checkmark' : 'location',
      timestamp: new Date().toISOString(),
      isProtected: protectedMode,
    });
  }, [addActivityLog, logsEnabled]);

  // Stable offset for fallback when backend is unreachable
  const fallbackOffsetRef = useRef({
    lat: (Math.random() - 0.5) * 0.004,
    lon: (Math.random() - 0.5) * 0.004
  });

  const buildFallbackProfile = useCallback((latitude: number, longitude: number): PrivacyProfile => {
    return {
      zone_center_lat: latitude,
      zone_center_lng: longitude,
      zone_radius_meters: 500,
      epsilon: 0.5,
      k: 5,
      l: 3,
      privacy_status: 'protected',
    };
  }, []);

  // const applyPrivacyProfile = useCallback(async (latitude: number, longitude: number, speed: number) => {
  //   const manager = zoneManagerRef.current;
  //   let result = await manager.processLocation(latitude, longitude, speed);
  //   let profile = result.profile;

  //   // if (!profile) {
  //   //   if (!hasLoggedBackendError.current) {
  //   //     console.log('API error, using offline profile');
  //   //     hasLoggedBackendError.current = true;
  //   //   }
  //   //   profile = buildFallbackProfile(latitude, longitude);
  //   //   manager.setProfile(profile);
  //   //   result = await manager.processLocation(latitude, longitude, speed);
  //   //   setIsConnected(false);
  //   // } else {
  //   //   setIsConnected(true);
  //   //   hasLoggedBackendError.current = false;
  //   // }

  //   // const metrics = { k: profile.k, l: profile.l, epsilon: profile.epsilon };
  //   // lastMetricsRef.current = metrics;
  //   // setPrivacyMetrics(metrics);
  //   // recordActivity(true);

  //   // const profileParams: PrivacyProfileParams = {
  //   //   zoneCenterLat: profile.zone_center_lat,
  //   //   zoneCenterLng: profile.zone_center_lng,
  //   //   zoneRadiusMeters: profile.zone_radius_meters,
  //   //   epsilon: profile.epsilon,
  //   // };

  //   // const lastProfile = lastProfileRef.current;
  //   // const profileChanged =
  //   //   !lastProfile ||
  //   //   lastProfile.zone_center_lat !== profile.zone_center_lat ||
  //   //   lastProfile.zone_center_lng !== profile.zone_center_lng ||
  //   //   lastProfile.zone_radius_meters !== profile.zone_radius_meters ||
  //   //   lastProfile.epsilon !== profile.epsilon;

  //   // if (profileChanged) {
  //   //   lastProfileRef.current = profile;
  //   //   if (isMockLocationRunning) {
  //   //     await updatePrivacyProfile(profileParams);
  //   //   }
  //   // }

  //   // if (Platform.OS !== 'android' || !isMockLocationRunning) {
  //   //   if (result.protectedLocation) {
  //   //     setProtectedLocation(
  //   //       result.protectedLocation.latitude,
  //   //       result.protectedLocation.longitude,
  //   //       metrics
  //   //     );
  //   //   } else {
  //   //     const pLat = latitude + fallbackOffsetRef.current.lat;
  //   //     const pLon = longitude + fallbackOffsetRef.current.lon;
  //   //     setProtectedLocation(pLat, pLon, metrics);
  //   //   }
  //   // }
  //   // ─── OFFLINE MODE (API ERROR) ──────────────────────────────────
  //   if (!profile) {
  //     if (!hasLoggedBackendError.current) {
  //       console.log('API error, forcing hardcoded offline offset');
  //       hasLoggedBackendError.current = true;
  //     }
  //     setIsConnected(false);

  //     // 1. Setup hardcoded fallback metrics
  //     const fallbackMetrics = { k: 5, l: 3, epsilon: 0.5 };
  //     lastMetricsRef.current = fallbackMetrics;
  //     setPrivacyMetrics(fallbackMetrics);
  //     recordActivity(true);

  //     // 2. Force the hardcoded offset calculation directly
  //     const pLat = latitude + fallbackOffsetRef.current.lat;
  //     const pLon = longitude + fallbackOffsetRef.current.lon;

  //     // 3. Update the UI directly
  //     if (Platform.OS !== 'android' || !isMockLocationRunning) {
  //       setProtectedLocation(pLat, pLon, fallbackMetrics);
  //     }

  //     // Short-circuit the function right here
  //     return { latitude: pLat, longitude: pLon }; 
  //   }

  //   // ─── ONLINE MODE (API SUCCESS) ─────────────────────────────────
  //   setIsConnected(true);
  //   hasLoggedBackendError.current = false;

  //   const metrics = { k: profile.k, l: profile.l, epsilon: profile.epsilon };
  //   lastMetricsRef.current = metrics;
  //   setPrivacyMetrics(metrics);
  //   recordActivity(true);

  //   const profileParams: PrivacyProfileParams = {
  //     zoneCenterLat: profile.zone_center_lat,
  //     zoneCenterLng: profile.zone_center_lng,
  //     zoneRadiusMeters: profile.zone_radius_meters,
  //     epsilon: profile.epsilon,
  //   };

  //   const lastProfile = lastProfileRef.current;
  //   const profileChanged =
  //     !lastProfile ||
  //     lastProfile.zone_center_lat !== profile.zone_center_lat ||
  //     lastProfile.zone_center_lng !== profile.zone_center_lng ||
  //     lastProfile.zone_radius_meters !== profile.zone_radius_meters ||
  //     lastProfile.epsilon !== profile.epsilon;

  //   if (profileChanged) {
  //     lastProfileRef.current = profile;
  //     if (isMockLocationRunning) {
  //       await updatePrivacyProfile(profileParams);
  //     }
  //   }

  //   if (Platform.OS !== 'android' || !isMockLocationRunning) {
  //     if (result.protectedLocation) {
  //       setProtectedLocation(
  //         result.protectedLocation.latitude,
  //         result.protectedLocation.longitude,
  //         metrics
  //       );
  //     }
  //   }

  //   return result.protectedLocation;
  // }, [
  //   buildFallbackProfile,
  //   isMockLocationRunning,
  //   recordActivity,
  //   setIsConnected,
  //   setPrivacyMetrics,
  //   setProtectedLocation,
  //   updatePrivacyProfile,
  // ]);
 const applyPrivacyProfile = useCallback(async (latitude: number, longitude: number, speed: number) => {
    const manager = zoneManagerRef.current;
    let result = await manager.processLocation(latitude, longitude, speed);
    let profile = result.profile;

    // ─── OFFLINE MODE (API ERROR OR SILENT DUMMY PROFILE) ─────────
    // We must check if epsilon is 0 to catch the silent failure
    if (!profile || profile.epsilon === 0) {
      if (!hasLoggedBackendError.current) {
        console.log('API error or invalid profile, forcing offline fallback');
        hasLoggedBackendError.current = true;
      }
      setIsConnected(false);

      // 1. Force the correct fallback values (0.02 epsilon = ~400m jump)
      profile = {
        zone_center_lat: latitude,
        zone_center_lng: longitude,
        zone_radius_meters: 500,
        epsilon: 0.02, 
        k: 5,
        l: 3,
        privacy_status: 'protected',
      };
      manager.setProfile(profile);

      // 2. We MUST manually override the protected location!
      // Otherwise, the manager will return your exact real coordinates.
      result.protectedLocation = {
        latitude: latitude + fallbackOffsetRef.current.lat,
        longitude: longitude + fallbackOffsetRef.current.lon,
      };
    } else {
      // ─── ONLINE MODE (API SUCCESS) ─────────────────────────────────
      setIsConnected(true);
      hasLoggedBackendError.current = false;
    }

    const metrics = { k: profile.k, l: profile.l, epsilon: profile.epsilon };
    lastMetricsRef.current = metrics;
    setPrivacyMetrics(metrics);
    recordActivity(true);

    const profileParams: PrivacyProfileParams = {
      zoneCenterLat: profile.zone_center_lat,
      zoneCenterLng: profile.zone_center_lng,
      zoneRadiusMeters: profile.zone_radius_meters,
      epsilon: profile.epsilon,
    };

    const lastProfile = lastProfileRef.current;
    const profileChanged =
      !lastProfile ||
      lastProfile.zone_center_lat !== profile.zone_center_lat ||
      lastProfile.zone_center_lng !== profile.zone_center_lng ||
      lastProfile.zone_radius_meters !== profile.zone_radius_meters ||
      lastProfile.epsilon !== profile.epsilon;

    if (profileChanged) {
      lastProfileRef.current = profile;
      if (isMockLocationRunning) {
        await updatePrivacyProfile(profileParams);
      }
    }

    // Only update UI manually if Android native mocking isn't running
    if (Platform.OS !== 'android' || !isMockLocationRunning) {
      if (result.protectedLocation) {
        setProtectedLocation(
          result.protectedLocation.latitude,
          result.protectedLocation.longitude,
          metrics
        );
      }
    }

    return result.protectedLocation || { latitude, longitude };
  }, [
    isMockLocationRunning,
    recordActivity,
    setIsConnected,
    setPrivacyMetrics,
    setProtectedLocation,
    updatePrivacyProfile,
  ]);

  const seedProfileFromReal = useCallback(async (): Promise<PrivacyProfile | null> => {
    if (Platform.OS !== 'android') {
      return null;
    }

    try {
      let lat: number | undefined;
      let lon: number | undefined;
      let spd = 0;

      const real = await MockLocationModule.getLastRealLocation();
      if (real) {
        lat = real.latitude;
        lon = real.longitude;
        spd = real.speed || 0;
      } else {
        // Fallback to the last known real location from the store if native listener hasn't fired yet
        const storeReal = useLocationStore.getState().realLocation;
        if (storeReal) {
          lat = storeReal.latitude;
          lon = storeReal.longitude;
        }
      }

      if (lat === undefined || lon === undefined) {
        return null;
      }

      setRealLocation(lat, lon);
      await applyPrivacyProfile(lat, lon, spd);
      return zoneManagerRef.current.getProfile();
    } catch (error) {
      console.log('Failed to seed protection from real GPS:', error);
      return null;
    }
  }, [applyPrivacyProfile, setRealLocation]);

  const toggleProtection = useCallback(async (enabled: boolean) => {
    // Guard: prevent concurrent or repeated invocations (fixes infinite log spam)
    if (isTogglingRef.current) {
      return;
    }
    isTogglingRef.current = true;

    try {
      lastUpdateRef.current = 0;

      if (!enabled) {
        // Stop mock location FIRST before switching mode.
        // This ensures expo-location doesn't read stale mock coordinates.
        await stopProtectionService();
        // Wait for the mock location service to fully tear down
        // (removeTestProvider + disable fused mock mode)
        await new Promise(resolve => setTimeout(resolve, 500));

        // Ignore expo-location updates for 5 seconds after turning off mock location.
        // This prevents the Android Fused Location Provider from giving us a cached mock location
        // right after we stop the mock provider. The UI will just use the last true real location
        // from the store during this grace period.
        ignoreFusedLocationUntil.current = Date.now() + 5000;

        setPrivacyMode('exact');
        clearProtectedLocation();
        zoneManagerRef.current.clearProfile();
        lastProfileRef.current = null;
        lastMetricsRef.current = null;
        recordActivity(false);
        // NOTE: No getCurrentPositionAsync here — the location useEffect
        // automatically restarts with watchPositionAsync when isProtected
        // changes to false, providing a fresh real location cleanly.
        return;
      }

      // Toggling ON
      setPrivacyMode('protected');

      // Seed protected location from real GPS — returns real coords
      // (protectedLocation from closure is null on first toggle, so we
      //  use the returned coords directly to avoid a stale-closure issue)
      const seededProfile = await seedProfileFromReal();
      const profile = seededProfile ?? zoneManagerRef.current.getProfile();

      if (profile) {
        const started = await startProtectionService({
          zoneCenterLat: profile.zone_center_lat,
          zoneCenterLng: profile.zone_center_lng,
          zoneRadiusMeters: profile.zone_radius_meters,
          epsilon: profile.epsilon,
        }, {
          baseUrl: backendBaseUrl.current,
          authToken: null,
        });
        if (!started) {
          // Mock location not configured — revert to exact mode
          setPrivacyMode('exact');
          clearProtectedLocation();
        }
      }
    } finally {
      isTogglingRef.current = false;
    }
  }, [
    clearProtectedLocation,
    recordActivity,
    seedProfileFromReal,
    setPrivacyMode,
    startProtectionService,
    stopProtectionService,
  ]);

  // Keep toggleProtectionRef always pointing to the latest version
  // so the ProtectionDisabledListener effect never needs to re-register
  useEffect(() => {
    toggleProtectionRef.current = toggleProtection;
  });

  // Check backend health on mount
  useEffect(() => {
    const checkBackendHealth = async () => {
      try {
        const health = await checkHealth();
        setIsConnected(health.status === 'ok');
        hasLoggedBackendError.current = false;
      } catch (err) {
        if (!hasLoggedBackendError.current) {
          console.log('Backend not reachable:', err);
          hasLoggedBackendError.current = true;
        }
        setIsConnected(false);
      }
    };
    checkBackendHealth();
  }, []);

  // Register the native ProtectionDisabled listener ONCE using the stable ref.
  // Previously this depended on `toggleProtection` directly, causing it to
  // unmount/remount on every render → repeated native events → log spam.
  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }

    const subscription = MockLocationModule.addProtectionDisabledListener(() => {
      // Always call the latest version of toggleProtection via the ref
      void toggleProtectionRef.current(false);
    });

    return () => {
      subscription.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Empty deps: register once on mount, use ref for latest callback

  // Keep UI in sync with the protected coordinates used by the native service
  useEffect(() => {
    if (Platform.OS !== 'android' || !isProtected) {
      return undefined;
    }

    const subscription = MockLocationModule.addProtectedLocationListener((location) => {
      const metrics = lastMetricsRef.current || { k: 0, l: 0, epsilon: 0 };
      setProtectedLocation(location.latitude, location.longitude, metrics);
    });

    return () => {
      subscription.remove();
    };
  }, [isProtected, setProtectedLocation]);

  // Sync local cache when the native service refreshes the privacy profile
  useEffect(() => {
    if (Platform.OS !== 'android' || !isProtected) {
      return undefined;
    }

    const subscription = MockLocationModule.addPrivacyProfileUpdatedListener((payload) => {
      const updatedProfile: PrivacyProfile = {
        zone_center_lat: payload.zone_center_lat,
        zone_center_lng: payload.zone_center_lng,
        zone_radius_meters: payload.zone_radius_meters,
        epsilon: payload.epsilon,
        k: payload.k ?? lastMetricsRef.current?.k ?? 0,
        l: payload.l ?? lastMetricsRef.current?.l ?? 0,
        privacy_status: 'protected',
      };

      const metrics = { k: updatedProfile.k, l: updatedProfile.l, epsilon: updatedProfile.epsilon };
      lastMetricsRef.current = metrics;
      setPrivacyMetrics(metrics);
      zoneManagerRef.current.setProfile(updatedProfile);
      lastProfileRef.current = updatedProfile;
      setIsConnected(true);
    });

    return () => {
      subscription.remove();
    };
  }, [isProtected, setIsConnected, setPrivacyMetrics]);

  // Request location permissions and get current location.
  //
  // When mock location is running on Android, we listen to the native
  // RealLocationUpdate event to update the "real location" dot on the map.
  // We do NOT call applyPrivacyProfile() here — the native foreground
  // service handles protected-location generation and backend refresh
  // autonomously and emits ProtectedLocationUpdate events (handled by
  // the separate useEffect above).
  //
  // When protection is OFF, we use expo-location as before.
  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;
    let realGpsSubscription: { remove: () => void } | null = null;

    const startLocationUpdates = async () => {
      try {
        setError(null);

        // Request permission
        const { status } = await Location.requestForegroundPermissionsAsync();
        console.log('Permission status:', status);
        if (status !== 'granted') {
          setError('Location permission denied');
          setIsLoading(false);
          return;
        }

        if (Platform.OS === 'android' && isProtected) {
          // ── MOCK ACTIVE ─────────────────────────────────────────
          // Listen to native RealLocationUpdate events from the
          // foreground service.  Only update the store so the
          // real-location dot moves on the map.  No throttle, no
          // backend call — the native service does all of that.
          console.log('Using native GPS listener (mock active)');

          realGpsSubscription = MockLocationModule.addRealLocationListener((location) => {
            setRealLocation(location.latitude, location.longitude);
            setIsLoading(false);
          });
        } else {
          // ── NORMAL MODE ─────────────────────────────────────────
          // Use expo-location (fused provider).
          const updateIntervalMs = NORMAL_LOCATION_UPDATE_INTERVAL_MS;
          console.log('Using expo-location (mock inactive)');

          locationSubscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: updateIntervalMs,
              distanceInterval: 0,
            },
            async (location) => {
              if (Date.now() < ignoreFusedLocationUntil.current) {
                console.log('Ignoring cached fused location after toggle off');
                return;
              }
              const { latitude, longitude } = location.coords;
              const speed = location.coords.speed || 0;

              setRealLocation(latitude, longitude);
              setIsLoading(false);

              if (useLocationStore.getState().privacyMode === 'protected') {
                await applyPrivacyProfile(latitude, longitude, speed);
              } else {
                clearProtectedLocation();
                recordActivity(false);
              }
            }
          );
        }

        console.log('Location subscription started');
      } catch (err) {
        console.error('Location error:', err);
        setError('Failed to get location');
        setIsLoading(false);
      }
    };

    startLocationUpdates();

    // Cleanup subscription on unmount
    return () => {
      if (locationSubscription) {
        locationSubscription.remove();
      }
      if (realGpsSubscription) {
        realGpsSubscription.remove();
      }
      if (updateTimerRef.current) {
        clearTimeout(updateTimerRef.current);
      }
    };
  }, [
    isProtected,
    setRealLocation,
    clearProtectedLocation,
    recordActivity,
  ]);

  // Display values
  const displayRealLocation = realLocation
    ? { lat: realLocation.latitude, lng: realLocation.longitude }
    : null;

  const displayProtectedLocation = isProtected && protectedLocation
    ? { lat: protectedLocation.latitude, lng: protectedLocation.longitude }
    : displayRealLocation;

  const displayMetrics = privacyMetrics || { k: 0, l: 0, epsilon: 0 };

  if (isLoading && !realLocation) {
    return (
      <SafeAreaView style={[globalStyles.screenContainer, styles.centered]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
        <Text style={[typography.body, { marginTop: spacing.m }]}>Getting your location...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={globalStyles.screenContainer}>
      <ScrollView contentContainerStyle={styles.scrollContent}>

        {/* Header Section */}
        <View style={styles.header}>
          <View>
            <Text style={typography.h1}>GeoShield</Text>
            <Text style={typography.bodySecondary}>Smart Location Privacy</Text>
          </View>
          <View style={styles.statusIndicator}>
            <View style={[
              styles.statusDot,
              { backgroundColor: isConnected ? colors.semantic.success : colors.semantic.warning }
            ]} />
            <Text style={typography.caption}>
              {isConnected ? 'Connected' : 'Offline'}
            </Text>
          </View>
        </View>

        {/* Error Message */}
        {error && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Privacy Status Card */}
        <PrivacyStatusCard isActive={isProtected} />

        <View style={[globalStyles.card, styles.toggleCard]}>
          <View style={styles.toggleRow}>
            <View>
              <Text style={typography.label}>Location Protection</Text>
              <Text style={typography.caption}>
                {isProtected ? 'Protected location shared with apps' : 'Exact location shared'}
              </Text>
            </View>
            <Switch
              value={isProtected}
              onValueChange={toggleProtection}
              trackColor={{ false: colors.neutral.border, true: colors.semantic.success }}
            />
          </View>
        </View>

        {/* Mock Location Status */}
        {isMockLocationSetup && (
          <View style={styles.mockLocationCard}>
            <View style={styles.mockLocationRow}>
              <View>
                <Text style={typography.label}>System-Wide Protection</Text>
                <Text style={typography.caption}>
                  {isMockLocationRunning
                    ? 'Other apps see protected location'
                    : 'Tap to enable for all apps'}
                </Text>
              </View>
              <View style={[
                styles.mockStatusBadge,
                { backgroundColor: isMockLocationRunning ? colors.semantic.success : colors.neutral.border }
              ]}>
                <Text style={[typography.caption, { color: isMockLocationRunning ? '#fff' : colors.neutral.textSecondary }]}>
                  {isMockLocationRunning ? 'ACTIVE' : 'OFF'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {!isMockLocationSetup && (
          <View style={styles.setupPromptCard}>
            <Text style={typography.label}>Mock Location Not Configured</Text>
            <Text style={typography.caption}>
              Go to Settings → Mock Location Setup to enable system-wide protection
            </Text>
          </View>
        )}

        {/* Map Preview Section */}
        <View style={styles.mapCard}>
          <Text style={[typography.h3, styles.sectionTitle]}>Live Preview</Text>
          <View style={styles.mapContainer}>
            <OSMMapView
              realLocation={displayRealLocation}
              protectedLocation={displayProtectedLocation}
              isProtected={isProtected}
              style={styles.map}
            />
          </View>
          <View style={styles.mapLegend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#e74c3c' }]} />
              <Text style={typography.caption}>Real Location</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#007AFF' }]} />
              <Text style={typography.caption}>Protected Location</Text>
            </View>
          </View>
        </View>

        {/* Location Info Card */}
        <LocationInfoCard
          realLocation={displayRealLocation || { lat: 0, lng: 0 }}
          protectedLocation={displayProtectedLocation || { lat: 0, lng: 0 }}
        />

        {/* Privacy Parameters */}
        <View style={styles.paramsSection}>
          <PrivacyParameterCard
            kValue={displayMetrics.k}
            lValue={displayMetrics.l}
            epsilon={displayMetrics.epsilon}
          />
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: spacing.l,
    paddingBottom: spacing.xxl,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xl,
    marginTop: spacing.m,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.neutral.surface,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.neutral.border,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.s,
  },
  errorCard: {
    backgroundColor: colors.semantic.error + '20',
    padding: spacing.m,
    borderRadius: layout.borderRadius,
    marginBottom: spacing.m,
    borderWidth: 1,
    borderColor: colors.semantic.error,
  },
  errorText: {
    ...typography.body,
    color: colors.semantic.error,
  },
  mapCard: {
    ...globalStyles.card,
    padding: spacing.m,
    marginTop: spacing.m,
  },
  sectionTitle: {
    marginBottom: spacing.m,
    paddingHorizontal: spacing.xs,
  },
  mapContainer: {
    height: 250,
    borderRadius: layout.borderRadius,
    overflow: 'hidden',
    backgroundColor: colors.neutral.background,
  },
  map: {
    flex: 1,
  },
  mapLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.m,
    gap: spacing.l,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: spacing.xs,
  },
  paramsSection: {
    marginTop: spacing.m,
  },
  mockLocationCard: {
    ...globalStyles.card,
    padding: spacing.m,
    marginTop: spacing.m,
    borderColor: colors.semantic.success,
    borderWidth: 1,
  },
  mockLocationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mockStatusBadge: {
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: 12,
  },
  toggleCard: {
    padding: spacing.m,
    marginTop: spacing.m,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.m,
  },
  setupPromptCard: {
    ...globalStyles.card,
    padding: spacing.m,
    marginTop: spacing.m,
    borderColor: colors.semantic.warning,
    borderWidth: 1,
    backgroundColor: colors.semantic.warning + '10',
  },
});
