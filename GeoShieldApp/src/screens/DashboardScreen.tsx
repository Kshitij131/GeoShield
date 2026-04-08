import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity } from 'react-native';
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
import MockLocationModule from '../native/MockLocationModule';
import { protectLocation, checkHealth } from '../api/privacyService';

export default function DashboardScreen() {
  const [isProtected, setIsProtected] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoggedBackendError = useRef(false);

  const { 
    realLocation, 
    protectedLocation, 
    privacyMetrics,
    mockLocation,
    setRealLocation, 
    setProtectedLocation 
  } = useLocationStore();

  // Mock location hook for system-wide location spoofing
  const { 
    isSetupComplete: isMockLocationSetup,
    isRunning: isMockLocationRunning,
    startMockLocation,
    stopMockLocation,
  } = useMockLocation();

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

  // Start mock location when protection is enabled and setup is complete
  useEffect(() => {
    const manageMockLocation = async () => {
      if (isProtected && isMockLocationSetup && protectedLocation && !isMockLocationRunning) {
        console.log('Starting mock location with protected coords:', protectedLocation);
        await startMockLocation(protectedLocation.latitude, protectedLocation.longitude);
      } else if (!isProtected && isMockLocationRunning) {
        console.log('Stopping mock location');
        await stopMockLocation();
      }
    };
    manageMockLocation();
  }, [isProtected, isMockLocationSetup, protectedLocation, isMockLocationRunning, startMockLocation, stopMockLocation]);

  // Request location permissions and get current location
  // When mock location is running, we use the native GPS listener to get REAL location
  // This prevents the feedback loop where we'd read our own mock location
  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;
    let realGpsSubscription: { remove: () => void } | null = null;

    const processLocation = async (latitude: number, longitude: number, speed: number) => {
      console.log('Processing real location:', { latitude, longitude });
      
      setRealLocation(latitude, longitude);
      setIsLoading(false);

      // Send to backend for privacy protection
      if (isProtected) {
        try {
          const response = await protectLocation(latitude, longitude, speed);
          setProtectedLocation(
            response.protected_latitude,
            response.protected_longitude,
            { k: response.k, l: response.l, epsilon: response.epsilon }
          );
          setIsConnected(true);
          hasLoggedBackendError.current = false;
        } catch (apiError) {
          if (!hasLoggedBackendError.current) {
            console.log('API error, using mock protection:', apiError);
            hasLoggedBackendError.current = true;
          }
          // Fallback to simple offset if backend is unavailable
          const latOffset = (Math.random() - 0.5) * 0.004;
          const lonOffset = (Math.random() - 0.5) * 0.004;
          setProtectedLocation(
            latitude + latOffset,
            longitude + lonOffset,
            { k: 5, l: 3, epsilon: 0.5 }
          );
          setIsConnected(false);
        }
      }
    };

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

        if (isMockLocationRunning) {
          // When mock location is active, use native GPS listener to get REAL location
          // This bypasses the mock location and reads directly from GPS hardware
          console.log('Using native GPS listener (mock active)');
          
          await MockLocationModule.startRealGpsListener();
          
          realGpsSubscription = MockLocationModule.addRealLocationListener((location) => {
            processLocation(location.latitude, location.longitude, location.speed);
          });
        } else {
          // Normal mode - use expo-location
          console.log('Using expo-location (mock inactive)');
          
          locationSubscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 5000,
              distanceInterval: 10,
            },
            async (location) => {
              const { latitude, longitude } = location.coords;
              const speed = location.coords.speed || 0;
              processLocation(latitude, longitude, speed);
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
        MockLocationModule.stopRealGpsListener();
      }
    };
  }, [isProtected, isMockLocationRunning, setRealLocation, setProtectedLocation]);

  // Display values
  const displayRealLocation = realLocation 
    ? { lat: realLocation.latitude, lng: realLocation.longitude }
    : null;

  const displayProtectedLocation = protectedLocation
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
  setupPromptCard: {
    ...globalStyles.card,
    padding: spacing.m,
    marginTop: spacing.m,
    borderColor: colors.semantic.warning,
    borderWidth: 1,
    backgroundColor: colors.semantic.warning + '10',
  },
});
