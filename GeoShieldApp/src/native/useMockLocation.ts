import { useEffect, useCallback, useRef } from 'react';
import { Platform, Alert } from 'react-native';
import MockLocationModule, { BackendConfigParams, PrivacyProfileParams } from '../native/MockLocationModule';
import { useLocationStore } from '../store/useLocationStore';

/**
 * Hook to manage system-level mock location
 * 
 * When enabled and configured, this hook will automatically push
 * protected coordinates to the Android location system, making
 * the protected location available to all apps.
 */
export function useMockLocation() {
  const { 
    mockLocation,
    setMockLocationRunning,
    setMockLocationSetupComplete,
  } = useLocationStore();
  
  const isStartingRef = useRef(false);

  // Check if mock location is set up
  const checkSetup = useCallback(async () => {
    if (Platform.OS !== 'android') return false;
    
    try {
      const isEnabled = await MockLocationModule.isMockLocationAppEnabled();
      setMockLocationSetupComplete(isEnabled);
      return isEnabled;
    } catch (error) {
      console.error('Error checking mock location setup:', error);
      return false;
    }
  }, [setMockLocationSetupComplete]);

  // Start mock location service
  const startProtectionService = useCallback(async (
    profile: PrivacyProfileParams,
    backendConfig: BackendConfigParams
  ) => {
    if (Platform.OS !== 'android') {
      console.log('Mock location only supported on Android');
      return false;
    }

    if (isStartingRef.current) {
      return false;
    }

    isStartingRef.current = true;

    try {
      const isSetup = await MockLocationModule.isMockLocationAppEnabled();
      setMockLocationSetupComplete(isSetup);
      
      if (!isSetup) {
        Alert.alert(
          'Setup Required',
          'Please configure mock location in Settings > Mock Location Setup before enabling system-wide protection.',
          [{ text: 'OK' }]
        );
        isStartingRef.current = false;
        return false;
      }

      await MockLocationModule.startProtectionService(profile, backendConfig);
      setMockLocationRunning(true);
      isStartingRef.current = false;
      return true;
    } catch (error: any) {
      console.error('Failed to start mock location:', error);
      
      if (error.message?.includes('not set as mock location provider')) {
        Alert.alert(
          'Permission Required',
          'GeoShield needs to be set as the Mock Location App in Developer Options.',
          [{ text: 'OK' }]
        );
      } else {
        Alert.alert('Error', 'Failed to start location protection: ' + error.message);
      }
      
      isStartingRef.current = false;
      return false;
    }
  }, [setMockLocationRunning, setMockLocationSetupComplete]);

  // Update mock location coordinates
  const updatePrivacyProfile = useCallback(async (profile: PrivacyProfileParams) => {
    if (Platform.OS !== 'android') return false;

    try {
      const isRunning = await MockLocationModule.isServiceRunning();

      if (isRunning) {
        await MockLocationModule.updatePrivacyProfile(profile);
        return true;
      }

      return false;
    } catch (error) {
      console.error('Failed to update privacy profile:', error);
      return false;
    }
  }, []);

  // Stop mock location service
  const stopProtectionService = useCallback(async () => {
    if (Platform.OS !== 'android') return false;

    try {
      await MockLocationModule.stopProtectionService();
      setMockLocationRunning(false);
      return true;
    } catch (error) {
      console.error('Failed to stop mock location:', error);
      return false;
    }
  }, [setMockLocationRunning]);

  // Check service status
  const checkServiceStatus = useCallback(async () => {
    if (Platform.OS !== 'android') return false;

    try {
      const isRunning = await MockLocationModule.isServiceRunning();
      setMockLocationRunning(isRunning);
      return isRunning;
    } catch (error) {
      console.error('Error checking service status:', error);
      return false;
    }
  }, [setMockLocationRunning]);

  // Check setup status on mount
  useEffect(() => {
    checkSetup();
    checkServiceStatus();
  }, [checkSetup, checkServiceStatus]);

  return {
    isSupported: Platform.OS === 'android',
    isSetupComplete: mockLocation.isSetupComplete,
    isRunning: mockLocation.isRunning,
    startProtectionService,
    updatePrivacyProfile,
    stopProtectionService,
    checkSetup,
    checkServiceStatus,
  };
}

export default useMockLocation;
