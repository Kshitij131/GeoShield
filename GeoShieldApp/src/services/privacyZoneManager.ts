import { protectLocation, PrivacyProfileResponse } from '../api/privacyService';
import { applyLaplaceNoiseToLocation } from '../utils/laplace';

const EARTH_RADIUS_METERS = 6371000;
const MIN_PROFILE_REFRESH_MS = 4000;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const distanceMeters = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) => {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
};

export type PrivacyProfile = PrivacyProfileResponse;

export interface ZoneProcessResult {
  profile: PrivacyProfile | null;
  protectedLocation: { latitude: number; longitude: number } | null;
  outsideZone: boolean;
  refreshInFlight: boolean;
}

export const createPrivacyZoneManager = () => {
  let profile: PrivacyProfile | null = null;
  let refreshPromise: Promise<PrivacyProfile | null> | null = null;
  let lastRefreshAt = 0;

  const setProfile = (next: PrivacyProfile) => {
    profile = next;
    lastRefreshAt = Date.now();
  };

  const clearProfile = () => {
    profile = null;
    lastRefreshAt = 0;
  };

  const isOutsideZone = (latitude: number, longitude: number) => {
    if (!profile) {
      return true;
    }
    const distance = distanceMeters(
      latitude,
      longitude,
      profile.zone_center_lat,
      profile.zone_center_lng
    );
    return distance > profile.zone_radius_meters;
  };

  const fetchProfile = async (
    latitude: number,
    longitude: number,
    speed: number
  ): Promise<PrivacyProfile | null> => {
    try {
      const nextProfile = await protectLocation(latitude, longitude, speed);
      setProfile(nextProfile);
      return nextProfile;
    } catch {
      return null;
    }
  };

  const processLocation = async (
    latitude: number,
    longitude: number,
    speed: number
  ): Promise<ZoneProcessResult> => {
    if (!profile) {
      const seededProfile = await fetchProfile(latitude, longitude, speed);
      if (!seededProfile) {
        return {
          profile: null,
          protectedLocation: null,
          outsideZone: true,
          refreshInFlight: false,
        };
      }
    }

    const outsideZone = isOutsideZone(latitude, longitude);
    const now = Date.now();

    if (
      outsideZone &&
      !refreshPromise &&
      now - lastRefreshAt >= MIN_PROFILE_REFRESH_MS
    ) {
      refreshPromise = fetchProfile(latitude, longitude, speed).finally(() => {
        refreshPromise = null;
      });
    }

    return {
      profile,
      protectedLocation: profile
        ? applyLaplaceNoiseToLocation(latitude, longitude, profile.epsilon)
        : null,
      outsideZone,
      refreshInFlight: Boolean(refreshPromise),
    };
  };

  return {
    getProfile: () => profile,
    setProfile,
    clearProfile,
    isOutsideZone,
    processLocation,
  };
};
