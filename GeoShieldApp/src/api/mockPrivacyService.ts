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

/**
 * Mocks the backend privacy engine POST /protect-location
 */
export const protectLocation = async (
  lat: number,
  lon: number,
  speed: number,
  timestamp: string
): Promise<PrivacyProfileResponse> => {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 800));

  // Simulate a zone center near the user with a fixed radius
  const centerLat = lat + (Math.random() - 0.5) * 0.001;
  const centerLon = lon + (Math.random() - 0.5) * 0.001;

  return {
    zone_center_lat: centerLat,
    zone_center_lng: centerLon,
    zone_radius_meters: 500,
    privacy_status: 'protected',
    k: Math.floor(Math.random() * 5) + 3, // k-anonymity between 3 and 7
    l: Math.floor(Math.random() * 3) + 2, // l-diversity between 2 and 4
    epsilon: parseFloat((Math.random() * 0.5 + 0.1).toFixed(2)), // DP epsilon 0.1 - 0.6
  };
};
