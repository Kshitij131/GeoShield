import { create } from 'zustand';

export type PrivacyMode = 'protected' | 'exact';

interface MockLocationState {
  isEnabled: boolean;
  isRunning: boolean;
  isSetupComplete: boolean;
}

interface LocationState {
  realLocation: { latitude: number; longitude: number } | null;
  protectedLocation: { latitude: number; longitude: number } | null;
  privacyMode: PrivacyMode;
  isLoading: boolean;
  privacyMetrics: { k: number; l: number; epsilon: number } | null;
  mockLocation: MockLocationState;
  
  setRealLocation: (lat: number, lon: number) => void;
  setProtectedLocation: (lat: number, lon: number, metrics: { k: number; l: number; epsilon: number }) => void;
  setPrivacyMode: (mode: PrivacyMode) => void;
  setIsLoading: (loading: boolean) => void;
  setMockLocationEnabled: (enabled: boolean) => void;
  setMockLocationRunning: (running: boolean) => void;
  setMockLocationSetupComplete: (complete: boolean) => void;
}

export const useLocationStore = create<LocationState>((set) => ({
  realLocation: null,
  protectedLocation: null,
  privacyMode: 'protected',
  isLoading: false,
  privacyMetrics: null,
  mockLocation: {
    isEnabled: false,
    isRunning: false,
    isSetupComplete: false,
  },

  setRealLocation: (latitude, longitude) => set({ realLocation: { latitude, longitude } }),
  setProtectedLocation: (latitude, longitude, metrics) => set({ 
    protectedLocation: { latitude, longitude }, 
    privacyMetrics: metrics 
  }),
  setPrivacyMode: (mode) => set({ privacyMode: mode }),
  setIsLoading: (loading) => set({ isLoading: loading }),
  setMockLocationEnabled: (enabled) => set((state) => ({ 
    mockLocation: { ...state.mockLocation, isEnabled: enabled } 
  })),
  setMockLocationRunning: (running) => set((state) => ({ 
    mockLocation: { ...state.mockLocation, isRunning: running } 
  })),
  setMockLocationSetupComplete: (complete) => set((state) => ({ 
    mockLocation: { ...state.mockLocation, isSetupComplete: complete } 
  })),
}));
