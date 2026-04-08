// API Configuration
// Change this URL based on your setup:
// - Android Emulator: http://10.0.2.2:8000
// - iOS Simulator: http://localhost:8000  
// - Physical Device: http://<your-computer-ip>:8000
// - Production: https://your-api-domain.com

import { Platform } from 'react-native';
import Constants from 'expo-constants';

const getExpoHostApiUrl = (): string | null => {
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) {
    return null;
  }

  const [host] = hostUri.split(':');
  if (!host) {
    return null;
  }

  return `http://${host}:8000`;
};

// Get the appropriate API URL based on platform
const getDefaultApiUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
  if (configuredUrl) {
    return configuredUrl;
  }

  // For physical device: use your computer's WiFi IP
  // Change this IP to match your network
  const PHYSICAL_DEVICE_IP = '10.20.49.207';
  
  if (__DEV__) {
    const expoHostApiUrl = getExpoHostApiUrl();
    if (expoHostApiUrl) {
      return expoHostApiUrl;
    }

    // Development mode - use physical device IP for Android
    if (Platform.OS === 'android') {
      return `http://${PHYSICAL_DEVICE_IP}:8000`;
    } else if (Platform.OS === 'ios') {
      return 'http://localhost:8000';
    }
  }
  
  // Production URL (update when deploying)
  return `http://${PHYSICAL_DEVICE_IP}:8000`;
};

export const API_CONFIG = {
  BASE_URL: getDefaultApiUrl(),
  TIMEOUT: 10000, // 10 seconds
  ENDPOINTS: {
    HEALTH: '/health',
    PROTECT_LOCATION: '/protect-location',
  },
};

export default API_CONFIG;
