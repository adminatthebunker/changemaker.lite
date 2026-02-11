import { create } from 'zustand';
import axios from 'axios';
import { api } from '@/lib/api';
import type {
  CanvassLocation,
  WalkingRoute,
  CanvassSession,
  RecordVisitPayload,
  CanvassVisit,
} from '@/types/canvass';
import type { PublicCut, MapSettings, ReverseGeocodeResult, GeocodeResult } from '@/types/api';

interface CanvassState {
  // Mode
  mode: 'free' | 'session';
  activeCutId: string | null;

  // Session
  session: CanvassSession | null;
  sessionLoading: boolean;

  // Locations
  locations: CanvassLocation[];
  locationsLoading: boolean;

  // Cuts & map settings
  cuts: PublicCut[];
  mapSettings: MapSettings | null;

  // Walking route
  route: WalkingRoute | null;
  routeVisible: boolean;

  // Selected location
  selectedLocationId: string | null;

  // GPS
  gpsFollowing: boolean;

  // Actions — data loading
  loadAllLocations: () => Promise<void>;
  loadCuts: () => Promise<void>;
  loadMapSettings: () => Promise<void>;
  loadSession: () => Promise<void>;
  loadRoute: (cutId: string, excludeVisited?: boolean, lat?: number, lng?: number) => Promise<void>;

  // Actions — session management
  enterSessionMode: (cutId: string, shiftId?: string, lat?: number, lng?: number) => Promise<void>;
  exitSessionMode: () => Promise<void>;
  startSession: (cutId: string, shiftId?: string, lat?: number, lng?: number) => Promise<CanvassSession>;
  endSession: () => Promise<void>;

  // Actions — location management
  loadLocations: (cutId: string) => Promise<void>;
  recordVisit: (payload: RecordVisitPayload) => Promise<CanvassVisit>;
  updateLocationFields: (id: string, data: Record<string, unknown>) => Promise<void>;
  addLocation: (data: Record<string, unknown>) => Promise<CanvassLocation>;
  reverseGeocode: (lat: number, lng: number) => Promise<ReverseGeocodeResult>;
  geocodeSearch: (address: string) => Promise<GeocodeResult>;

  // Actions — UI
  selectLocation: (id: string | null) => void;
  toggleRoute: () => void;
  setGpsFollowing: (v: boolean) => void;
  reset: () => void;
}

export const useCanvassStore = create<CanvassState>((set, get) => ({
  mode: 'free',
  activeCutId: null,
  session: null,
  sessionLoading: false,
  locations: [],
  locationsLoading: false,
  cuts: [],
  mapSettings: null,
  route: null,
  routeVisible: false,
  selectedLocationId: null,
  gpsFollowing: true,

  // ─── Data Loading ──────────────────────────────────────────────────

  loadAllLocations: async (bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }) => {
    set({ locationsLoading: true });
    try {
      let url = '/map/canvass/locations';
      if (bounds) {
        const params = new URLSearchParams({
          minLat: bounds.minLat.toString(),
          maxLat: bounds.maxLat.toString(),
          minLng: bounds.minLng.toString(),
          maxLng: bounds.maxLng.toString(),
        });
        url += `?${params}`;
      }
      const { data } = await api.get(url);
      set({ locations: data });
    } finally {
      set({ locationsLoading: false });
    }
  },

  loadCuts: async () => {
    try {
      const { data } = await axios.get('/api/map/cuts/public');
      set({ cuts: data });
    } catch {
      // Non-critical — cuts overlay just won't show
    }
  },

  loadMapSettings: async () => {
    try {
      const { data } = await axios.get('/api/map/settings');
      set({ mapSettings: data });
    } catch {
      // Non-critical — use default center/zoom
    }
  },

  loadSession: async () => {
    set({ sessionLoading: true });
    try {
      const { data } = await api.get('/map/canvass/my/session');
      if (data) {
        set({ session: data, mode: 'session', activeCutId: data.cutId });
      } else {
        set({ session: null });
      }
    } catch {
      set({ session: null });
    } finally {
      set({ sessionLoading: false });
    }
  },

  loadLocations: async (
    cutId,
    bounds?: {
      minLat: number;
      maxLat: number;
      minLng: number;
      maxLng: number;
    }
  ) => {
    set({ locationsLoading: true });
    try {
      let url = `/map/canvass/cuts/${cutId}/locations`;
      if (bounds) {
        const params = new URLSearchParams({
          minLat: bounds.minLat.toString(),
          maxLat: bounds.maxLat.toString(),
          minLng: bounds.minLng.toString(),
          maxLng: bounds.maxLng.toString(),
        });
        url += `?${params}`;
      }
      const { data } = await api.get(url);
      set({ locations: data });
    } finally {
      set({ locationsLoading: false });
    }
  },

  loadRoute: async (cutId, excludeVisited = true, lat, lng) => {
    const params = new URLSearchParams();
    if (excludeVisited) params.set('excludeVisited', 'true');
    if (lat !== undefined) params.set('startLatitude', lat.toString());
    if (lng !== undefined) params.set('startLongitude', lng.toString());
    const { data } = await api.get(`/map/canvass/cuts/${cutId}/route?${params}`);
    set({ route: data });
  },

  // ─── Session Management ────────────────────────────────────────────

  enterSessionMode: async (cutId, shiftId, lat, lng) => {
    const { session } = get();
    // End any existing session for a different cut
    if (session && session.cutId !== cutId) {
      await api.post(`/map/canvass/sessions/${session.id}/end`);
    }

    // Start new session if none or different cut
    if (!session || session.cutId !== cutId) {
      const { data } = await api.post('/map/canvass/sessions', {
        cutId,
        shiftId,
        startLatitude: lat,
        startLongitude: lng,
      });
      set({ session: data });
    }

    // Load cut-filtered locations
    set({ locationsLoading: true, mode: 'session', activeCutId: cutId });
    try {
      const { data } = await api.get(`/map/canvass/cuts/${cutId}/locations`);
      set({ locations: data });
    } finally {
      set({ locationsLoading: false });
    }
  },

  exitSessionMode: async () => {
    const { session } = get();
    if (session) {
      await api.post(`/map/canvass/sessions/${session.id}/end`);
    }
    set({
      session: null,
      mode: 'free',
      activeCutId: null,
      route: null,
      routeVisible: false,
    });
    // Reload all locations
    await get().loadAllLocations();
  },

  startSession: async (cutId, shiftId, lat, lng) => {
    const { data } = await api.post('/map/canvass/sessions', {
      cutId,
      shiftId,
      startLatitude: lat,
      startLongitude: lng,
    });
    set({ session: data });
    return data;
  },

  endSession: async () => {
    const { session } = get();
    if (!session) return;
    await api.post(`/map/canvass/sessions/${session.id}/end`);
    set({ session: null });
  },

  // ─── Location Management ───────────────────────────────────────────

  recordVisit: async (payload) => {
    const { data } = await api.post('/map/canvass/visits', payload);

    // Optimistic update: mark the location as visited in local state
    set((state) => ({
      locations: state.locations.map((loc) =>
        loc.id === payload.locationId
          ? {
              ...loc,
              lastVisit: {
                outcome: payload.outcome,
                visitedAt: new Date().toISOString(),
                visitorName: null,
                isMyVisit: true,
              },
            }
          : loc,
      ),
      selectedLocationId: null,
    }));

    return data;
  },

  updateLocationFields: async (id, data) => {
    await api.put(`/map/canvass/locations/${id}`, data);

    // Optimistic update in locations array
    set((state) => ({
      locations: state.locations.map((loc) =>
        loc.id === id
          ? {
              ...loc,
              ...data,
              // Keep lastVisit, latitude, longitude from existing
            }
          : loc,
      ),
    }));
  },

  addLocation: async (data) => {
    const { data: newLoc } = await api.post('/map/canvass/locations', data);

    // Build a CanvassLocation from the response
    const canvassLoc: CanvassLocation = {
      id: newLoc.id,
      latitude: Number(newLoc.latitude),
      longitude: Number(newLoc.longitude),
      address: newLoc.address,
      unitNumber: newLoc.unitNumber,
      firstName: newLoc.firstName,
      lastName: newLoc.lastName,
      supportLevel: newLoc.supportLevel,
      sign: newLoc.sign,
      signSize: newLoc.signSize,
      notes: newLoc.notes,
      lastVisit: null,
    };

    set((state) => ({ locations: [canvassLoc, ...state.locations] }));
    return canvassLoc;
  },

  reverseGeocode: async (lat, lng) => {
    const { data } = await api.post('/map/canvass/reverse-geocode', {
      latitude: lat,
      longitude: lng,
    });
    return data;
  },

  geocodeSearch: async (address) => {
    const { data } = await api.post('/map/canvass/geocode-search', { address });
    return data;
  },

  // ─── UI ────────────────────────────────────────────────────────────

  selectLocation: (id) => set({ selectedLocationId: id }),

  toggleRoute: () => set((state) => ({ routeVisible: !state.routeVisible })),

  setGpsFollowing: (v) => set({ gpsFollowing: v }),

  reset: () =>
    set({
      mode: 'free',
      activeCutId: null,
      session: null,
      sessionLoading: false,
      locations: [],
      locationsLoading: false,
      cuts: [],
      mapSettings: null,
      route: null,
      routeVisible: false,
      selectedLocationId: null,
      gpsFollowing: true,
    }),
}));
