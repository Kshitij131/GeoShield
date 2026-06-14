import { create } from 'zustand';

export type PrivacyMode = 'protected' | 'exact';

export interface ActivityLogEntry {
  id: string;
  appName: string;
  iconName?: string;
  timestamp: string;
  isProtected: boolean;
}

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
  logsEnabled: boolean;
  activityLog: ActivityLogEntry[];
  
  setRealLocation: (lat: number, lon: number) => void;
  setProtectedLocation: (lat: number, lon: number, metrics: { k: number; l: number; epsilon: number }) => void;
  setPrivacyMetrics: (metrics: { k: number; l: number; epsilon: number }) => void;
  clearProtectedLocation: () => void;
  setPrivacyMode: (mode: PrivacyMode) => void;
  setIsLoading: (loading: boolean) => void;
  setMockLocationEnabled: (enabled: boolean) => void;
  setMockLocationRunning: (running: boolean) => void;
  setMockLocationSetupComplete: (complete: boolean) => void;
  setLogsEnabled: (enabled: boolean) => void;
  addActivityLog: (entry: Omit<ActivityLogEntry, 'id'>) => void;
  clearActivityLog: () => void;
}

export const useLocationStore = create<LocationState>((set) => ({
  realLocation: null,
  protectedLocation: null,
  privacyMode: 'exact',
  isLoading: false,
  privacyMetrics: null,
  mockLocation: {
    isEnabled: false,
    isRunning: false,
    isSetupComplete: false,
  },
  logsEnabled: true,
  activityLog: [],

  setRealLocation: (latitude, longitude) => set({ realLocation: { latitude, longitude } }),
  setProtectedLocation: (latitude, longitude, metrics) => set({ 
    protectedLocation: { latitude, longitude }, 
    privacyMetrics: metrics 
  }),
  setPrivacyMetrics: (metrics) => set({ privacyMetrics: metrics }),
  clearProtectedLocation: () => set({ protectedLocation: null, privacyMetrics: null }),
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
  setLogsEnabled: (enabled) => set({ logsEnabled: enabled }),
  addActivityLog: (entry) =>
    set((state) => {
      const newEntry: ActivityLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        ...entry,
      };
      const nextLog = [newEntry, ...state.activityLog].slice(0, 50);
      return { activityLog: nextLog };
    }),
  clearActivityLog: () => set({ activityLog: [] }),
}));
