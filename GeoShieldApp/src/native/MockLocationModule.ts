import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

interface RealLocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number;
  speed: number;
  timestamp: number;
}

interface GeoShieldLocationInterface {
  startMockLocation(latitude: number, longitude: number): Promise<boolean>;
  updateMockLocation(latitude: number, longitude: number): Promise<boolean>;
  stopMockLocation(): Promise<boolean>;
  isMockLocationAppEnabled(): Promise<boolean>;
  isServiceRunning(): Promise<boolean>;
  openDeveloperOptions(): Promise<boolean>;
  isDeveloperOptionsEnabled(): Promise<boolean>;
  startRealGpsListener(): Promise<boolean>;
  stopRealGpsListener(): Promise<boolean>;
  getLastRealLocation(): Promise<RealLocationData | null>;
}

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
   * Start mock location service with given coordinates
   * @param latitude - Latitude coordinate
   * @param longitude - Longitude coordinate
   * @returns Promise<boolean> - true if started successfully
   * @throws Error if app is not set as mock location provider
   */
  startMockLocation: async (latitude: number, longitude: number): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.startMockLocation(latitude, longitude);
  },

  /**
   * Update mock location coordinates while service is running
   * @param latitude - New latitude coordinate
   * @param longitude - New longitude coordinate
   * @returns Promise<boolean> - true if updated successfully
   */
  updateMockLocation: async (latitude: number, longitude: number): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.updateMockLocation(latitude, longitude);
  },

  /**
   * Stop mock location service
   * @returns Promise<boolean> - true if stopped successfully
   */
  stopMockLocation: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Mock location is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.stopMockLocation();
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
   * Start listening to real GPS location (bypasses mock location)
   * This reads directly from GPS hardware, not the fused/mock provider
   * @returns Promise<boolean> - true if started successfully
   */
  startRealGpsListener: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      console.warn('Real GPS listener is only supported on Android');
      return false;
    }
    return GeoShieldLocationNative.startRealGpsListener();
  },

  /**
   * Stop listening to real GPS location
   * @returns Promise<boolean> - true if stopped successfully
   */
  stopRealGpsListener: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }
    return GeoShieldLocationNative.stopRealGpsListener();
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

  /**
   * Check if the platform supports mock location
   * @returns boolean - true if Android, false otherwise
   */
  isSupported: (): boolean => {
    return Platform.OS === 'android';
  },
};

export default MockLocationModule;
