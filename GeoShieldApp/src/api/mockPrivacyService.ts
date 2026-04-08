export interface PrivacyLocationRequest {
  latitude: number;
  longitude: number;
  speed: number;
  timestamp: string;
}

export interface PrivacyLocationResponse {
  protected_latitude: number;
  protected_longitude: number;
  privacy_status: 'protected' | 'exact';
  k: number;
  l: number;
  epsilon: number;
}

/**
 * Mocks the backend privacy engine POST /protect-location
 */
export const protectLocation = async (
  lat: number,
  lon: number,
  speed: number,
  timestamp: string
): Promise<PrivacyLocationResponse> => {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 800));

  // Simulate applying Laplace noise/k-anonymity by shifting coordinates
  // Shift by roughly up to 500 meters
  const latShift = (Math.random() - 0.5) * 0.004;
  const lonShift = (Math.random() - 0.5) * 0.004;

  return {
    protected_latitude: lat + latShift,
    protected_longitude: lon + lonShift,
    privacy_status: 'protected',
    k: Math.floor(Math.random() * 5) + 3, // k-anonymity between 3 and 7
    l: Math.floor(Math.random() * 3) + 2, // l-diversity between 2 and 4
    epsilon: parseFloat((Math.random() * 0.5 + 0.1).toFixed(2)), // DP epsilon 0.1 - 0.6
  };
};
