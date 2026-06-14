import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

interface RealLocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number;
  speed: number;
  timestamp: number;
}

export interface PrivacyProfileParams {
  zoneCenterLat: number;
  zoneCenterLng: number;
  zoneRadiusMeters: number;
  epsilon: number;
}

export interface BackendConfigParams {
  baseUrl: string;
  authToken?: string | null;
}

interface GeoShieldLocationInterface {
  startProtectionService(
    zoneCenterLat: number,
    zoneCenterLng: number,
    zoneRadiusMeters: number,
    epsilon: number,
    backendBaseUrl: string,
    authToken: string | null
  ): Promise<boolean>;
  updatePrivacyProfile(
    zoneCenterLat: number,
    zoneCenterLng: number,
    zoneRadiusMeters: number,
    epsilon: number
  ): Promise<boolean>;
  stopProtectionService(): Promise<boolean>;
  isMockLocationAppEnabled(): Promise<boolean>;
  isServiceRunning(): Promise<boolean>;
  openDeveloperOptions(): Promise<boolean>;
  isDeveloperOptionsEnabled(): Promise<boolean>;
  getLastRealLocation(): Promise<RealLocationData | null>;
}

const EVENT_PROTECTION_DISABLED = 'ProtectionDisabled';
const EVENT_PROTECTED_LOCATION_UPDATE = 'ProtectedLocationUpdate';
const EVENT_ZONE_EXPIRED = 'PrivacyZoneExpired';
const EVENT_PRIVACY_PROFILE_UPDATED = 'PrivacyProfileUpdated';

const LINKING_ERROR =
  `The package 'GeoShieldLocation' doesn't seem to be linked. Make sure: \n\n` +
  Platform.select({ ios: "- You have run 'pod install'\n", default: '' }) +
  '- You rebuilt the app after installing the package\n' +
  '- You are not using Expo Go (use expo run:android instead)\n';

// Get the native module with fallback for missing module
const GeoShieldLocationNative: GeoShieldLocationInterface = NativeModules.GeoShieldLocation
  ? NativeModules.GeoShieldLocation
  : new Proxy(
      {},
      {
        get() {
          throw new Error(LINKING_ERROR);
        },
      }
    );

// Event emitter for receiving real GPS updates
const eventEmitter = NativeModules.GeoShieldLocation 
  ? new NativeEventEmitter(NativeModules.GeoShieldLocation)
  : null;

/**
 * Mock Location Module for Android
 * 
 * Provides system-level mock location capabilities that work with
 * other apps like Google Maps, Uber, etc.
 * 
 * IMPORTANT: User must enable Developer Options and select GeoShieldApp
 * as the Mock Location App in Developer Options for this to work.
 */
export const MockLocationModule = {
  /**
   * Start the protection service with the cached privacy profile
   * @returns Promise<boolean> - true if started successfully
   * @throws Error if app is not set as mock location provider
   */
  startProtectionService: async (
    profile: PrivacyProfileParams,
    backendConfig: BackendConfigParams
  ): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.startProtectionService(
      profile.zoneCenterLat,
      profile.zoneCenterLng,
      profile.zoneRadiusMeters,
      profile.epsilon,
      backendConfig.baseUrl,
      backendConfig.authToken ?? null
    );
  },

  /**
   * Update the cached privacy profile while service is running
   */
  updatePrivacyProfile: async (profile: PrivacyProfileParams): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.updatePrivacyProfile(
      profile.zoneCenterLat,
      profile.zoneCenterLng,
      profile.zoneRadiusMeters,
      profile.epsilon
    );
  },

  /**
   * Stop the protection service
   * @returns Promise<boolean> - true if stopped successfully
   */
  stopProtectionService: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.stopProtectionService();
  },

  /**
   * Check if app is set as mock location provider in Developer Options
   * @returns Promise<boolean> - true if app is set as mock location provider
   */
  isMockLocationAppEnabled: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }
    return GeoShieldLocationNative.isMockLocationAppEnabled();
  },

  /**
   * Check if mock location service is currently running
   * @returns Promise<boolean> - true if service is running
   */
  isServiceRunning: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }
    return GeoShieldLocationNative.isServiceRunning();
  },

  /**
   * Open Developer Options settings screen
   * User needs to manually select GeoShieldApp as Mock Location App
   * @returns Promise<boolean> - true if settings opened successfully
   */
  openDeveloperOptions: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Developer options is only available on Android');
      return false;
    }
    return GeoShieldLocationNative.openDeveloperOptions();
  },

  /**
   * Check if Developer Options is enabled on the device
   * @returns Promise<boolean> - true if Developer Options is enabled
   */
  isDeveloperOptionsEnabled: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }
    return GeoShieldLocationNative.isDeveloperOptionsEnabled();
  },

  /**
   * Get the last known real GPS location (not mock)
   * @returns Promise<RealLocationData | null> - location data or null
   */
  getLastRealLocation: async (): Promise<RealLocationData | null> => {
    if (Platform.OS !== 'android') {
      return null;
    }
    return GeoShieldLocationNative.getLastRealLocation();
  },

  /**
   * Subscribe to real GPS location updates
   * @param callback - Function called with real location data
   * @returns Subscription object with remove() method
   */
  addRealLocationListener: (callback: (location: RealLocationData) => void) => {
    if (!eventEmitter) {
      console.warn('Event emitter not available');
      return { remove: () => {} };
    }
    return eventEmitter.addListener('RealLocationUpdate', callback);
  },

  addProtectedLocationListener: (callback: (location: RealLocationData) => void) => {
    if (!eventEmitter) {
      console.warn('Event emitter not available');
      return { remove: () => {} };
    }
    return eventEmitter.addListener(EVENT_PROTECTED_LOCATION_UPDATE, callback);
  },

  addZoneExpiredListener: (callback: (payload: { distance_meters?: number }) => void) => {
    if (!eventEmitter) {
      console.warn('Event emitter not available');
      return { remove: () => {} };
    }
    return eventEmitter.addListener(EVENT_ZONE_EXPIRED, callback);
  },

  addPrivacyProfileUpdatedListener: (callback: (payload: {
    zone_center_lat: number;
    zone_center_lng: number;
    zone_radius_meters: number;
    epsilon: number;
    k: number;
    l: number;
  }) => void) => {
    if (!eventEmitter) {
      console.warn('Event emitter not available');
      return { remove: () => {} };
    }
    return eventEmitter.addListener(EVENT_PRIVACY_PROFILE_UPDATED, callback);
  },

  addProtectionDisabledListener: (callback: (payload: { reason?: string }) => void) => {
    if (!eventEmitter) {
      console.warn('Event emitter not available');
      return { remove: () => {} };
    }
    return eventEmitter.addListener(EVENT_PROTECTION_DISABLED, callback);
  },

  /**
   * Check if the platform supports mock location
   * @returns boolean - true if Android, false otherwise
   */
  isSupported: (): boolean => {
    return Platform.OS === 'android';
  },
};

export default MockLocationModule;
