import axios from 'axios';
import { API_CONFIG } from './config';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface PrivacyLocationRequest {
  latitude: number;
  longitude: number;
  speed: number;
  timestamp: string;
}

export interface PrivacyProfileResponse {
  zone_center_lat: number;
  zone_center_lng: number;
  zone_radius_meters: number;
  epsilon: number;
  k: number;
  l: number;
  privacy_status: 'protected' | 'exact';
}

export interface HealthCheckResponse {
  status: string;
  service: string;
  model_loaded: boolean;
}

/**
 * Check if the backend is healthy and reachable
 */
export const checkHealth = async (): Promise<HealthCheckResponse> => {
  const response = await api.get<HealthCheckResponse>(API_CONFIG.ENDPOINTS.HEALTH);
  return response.data;
};

/**
 * Send location to backend for privacy protection
 */
export const protectLocation = async (
  latitude: number,
  longitude: number,
  speed: number = 0,
  timestamp?: string
): Promise<PrivacyProfileResponse> => {
  const request: PrivacyLocationRequest = {
    latitude,
    longitude,
    speed,
    timestamp: timestamp || new Date().toISOString(),
  };

  const response = await api.post<PrivacyProfileResponse>(
    API_CONFIG.ENDPOINTS.PROTECT_LOCATION, 
    request
  );
  return response.data;
};

/**
 * Set custom API base URL (useful for testing with different backends)
 */
export const setApiBaseUrl = (url: string) => {
  api.defaults.baseURL = url;
};

/**
 * Get current API base URL
 */
export const getApiBaseUrl = () => api.defaults.baseURL;

export default api;
