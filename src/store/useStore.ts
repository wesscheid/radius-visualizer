import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../firebase';
import { doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';

export interface Group {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  showAnalysis?: boolean;
  userId?: string;
}

export interface Radius {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius: number;
  radiusMin?: number; // For hybrid mode
  radiusMax?: number; // For hybrid mode
  color: string;
  opacity: number;
  visible: boolean;
  borderStyle: 'solid' | 'dashed' | 'dotted';
  fill: boolean;
  outline: boolean;
  userId?: string;
  groupId?: string | null;
  reliability?: number; // 0-100, for weighted trilateration
  notes?: string;
}

export interface IntersectionPoint {
  id: string;
  lat: number;
  lng: number;
  type: '2-circle' | '3-circle' | 'best-fit';
  confidence: number; // 0-1
  errorRadius?: number; // meters
  parents: string[]; // IDs of radii involved
  color?: string;
  polygonPoints?: { lat: number, lng: number }[]; // For outlining overlap area
}

interface AppState {
  radii: Radius[];
  groups: Group[];
  selectedRadiusId: string | null;
  locatingMode: 'standard' | 'hybrid';
  mapCenter: { lat: number; lng: number };
  mapZoom: number;
  sidebarOpen: boolean;
  sidebarHeight: number; // For mobile view, as a percentage of viewport height
  loading: boolean;
  geolocationDenied: boolean;
  showGeolocationWarning: boolean;
  
  // Measurement Tool State
  isMeasuring: boolean;
  measurementPoints: { lat: number; lng: number }[];

  // Trilateration State
  intersections: IntersectionPoint[];
  showIntersections: boolean;
  hideInputRadii: boolean;
  showUngroupedAnalysis: boolean;
  focusOverlap: boolean; // New state for hybrid mode

  // Actions
  setRadii: (radii: Radius[]) => void;
  setGroups: (groups: Group[]) => void;
  addRadius: (lat: number, lng: number, userId?: string, options?: { radius?: number, radiusMin?: number, radiusMax?: number, groupId?: string | null }) => Promise<void>;
  updateRadius: (id: string, updates: Partial<Radius>) => Promise<void>;
  removeRadius: (id: string) => Promise<void>;
  
  addGroup: (name: string, color: string, userId?: string) => Promise<string>;
  updateGroup: (id: string, updates: Partial<Group>) => Promise<void>;
  removeGroup: (id: string) => Promise<void>;
  clearAllRadii: () => Promise<void>;
  
  setLocatingMode: (mode: 'standard' | 'hybrid') => void;
  selectRadius: (id: string | null) => void;
  setMapCenter: (lat: number, lng: number) => void;
  setMapZoom: (zoom: number) => void;
  toggleSidebar: () => void;
  setSidebarHeight: (height: number) => void;
  setLoading: (loading: boolean) => void;

  // Measurement Actions
  toggleMeasurementMode: () => void;
  addMeasurementPoint: (lat: number, lng: number) => void;
  clearMeasurement: () => void;

  // Trilateration Actions
  setIntersections: (points: IntersectionPoint[]) => void;
  toggleIntersectionDisplay: () => void;
  toggleHideInputRadii: () => void;
  toggleFocusOverlap: () => void;
  toggleGroupAnalysis: (groupId: string) => void;
  toggleUngroupedAnalysis: () => void;
  setGeolocationDenied: (denied: boolean) => void;
  setShowGeolocationWarning: (show: boolean) => void;
}

const DEFAULT_COLORS = ['#EF4444', '#F97316', '#F59E0B', '#10B981', '#3B82F6', '#6366F1', '#8B5CF6', '#EC4899'];

const filterUndefined = (obj: any) => {
  return Object.entries(obj).reduce((acc, [key, value]) => {
    if (value !== undefined) {
      acc[key] = value;
    }
    return acc;
  }, {} as any);
};

export const useStore = create<AppState>((set, get) => ({
  radii: [],
  groups: [],
  selectedRadiusId: null,
  locatingMode: 'standard',
  mapCenter: { lat: 29.9511, lng: -90.0715 },
  mapZoom: 10,
  sidebarOpen: true,
  sidebarHeight: 50, // Initial height for mobile
  loading: false,
  geolocationDenied: false,
  showGeolocationWarning: false,
  
  isMeasuring: false,
  measurementPoints: [],
  
  intersections: [],
  showIntersections: true,
  hideInputRadii: false,
  showUngroupedAnalysis: false,
  focusOverlap: false,

  setRadii: (radii) => set({ radii }),
  setGroups: (groups) => set({ groups }),
  setLoading: (loading) => set({ loading }),

  addRadius: async (lat, lng, userId, options) => {
    const { radii, locatingMode } = get();
    const newColor = DEFAULT_COLORS[radii.length % DEFAULT_COLORS.length];
    const id = uuidv4();
    
    // Default values based on mode
    const defaultRadius = options?.radius ?? 8046.72; // 5 miles
    const newRadius: Radius = {
      id,
      name: `Location ${radii.length + 1}`,
      lat,
      lng,
      radius: defaultRadius,
      radiusMin: options?.radiusMin ?? (locatingMode === 'hybrid' ? defaultRadius * 0.8 : undefined),
      radiusMax: options?.radiusMax ?? (locatingMode === 'hybrid' ? defaultRadius * 1.2 : undefined),
      color: newColor,
      opacity: 0.3,
      visible: true,
      borderStyle: 'solid',
      fill: true,
      outline: true,
      userId,
      groupId: options?.groupId ?? null,
      reliability: 100,
      notes: ''
    };

    if (userId) {
      await setDoc(doc(db, 'radii', id), filterUndefined(newRadius));
    } else {
      set((state) => ({ radii: [...state.radii, newRadius], selectedRadiusId: id }));
    }
  },

  updateRadius: async (id, updates) => {
    // Never persist an invalid coordinate (NaN from a cleared field,
    // out-of-range latitude, ...), whatever the caller parsed.
    if (updates.lat !== undefined &&
        (!Number.isFinite(updates.lat) || updates.lat < -90 || updates.lat > 90)) {
      const { lat, ...rest } = updates;
      updates = rest;
    }
    if (updates.lng !== undefined &&
        (!Number.isFinite(updates.lng) || updates.lng < -180 || updates.lng > 180)) {
      const { lng, ...rest } = updates;
      updates = rest;
    }
    const radius = get().radii.find(r => r.id === id);
    if (radius?.userId) {
      await setDoc(doc(db, 'radii', id), filterUndefined({ ...radius, ...updates }));
    } else {
      set((state) => ({
        radii: state.radii.map((r) => (r.id === id ? { ...r, ...updates } : r)),
      }));
    }
  },

  removeRadius: async (id) => {
    const radius = get().radii.find(r => r.id === id);
    if (radius?.userId) {
      await deleteDoc(doc(db, 'radii', id));
    } else {
      set((state) => ({
        radii: state.radii.filter((r) => r.id !== id),
        selectedRadiusId: state.selectedRadiusId === id ? null : state.selectedRadiusId,
      }));
    }
  },

  addGroup: async (name, color, userId) => {
    const id = uuidv4();
    const newGroup: Group = {
      id,
      name,
      color,
      visible: true,
      showAnalysis: false,
      userId
    };

    if (userId) {
      await setDoc(doc(db, 'groups', id), filterUndefined(newGroup));
    } else {
      set((state) => ({ groups: [...state.groups, newGroup] }));
    }
    return id; // Return the ID of the newly created group
  },

  updateGroup: async (id, updates) => {
    const group = get().groups.find(g => g.id === id);
    if (group?.userId) {
      await setDoc(doc(db, 'groups', id), filterUndefined({ ...group, ...updates }));
    } else {
      set((state) => ({
        groups: state.groups.map((g) => (g.id === id ? { ...g, ...updates } : g)),
      }));
    }
  },

  removeGroup: async (id) => {
    const { groups, radii } = get();
    const group = groups.find(g => g.id === id);
    const groupRadii = radii.filter(r => r.groupId === id);
    
    if (group?.userId) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'groups', id));
      
      // Update all associated radii to be ungrouped
      groupRadii.forEach(r => {
        batch.update(doc(db, 'radii', r.id), { groupId: null });
      });
      
      await batch.commit();
    }
    
    set((state) => ({
      groups: state.groups.filter((g) => g.id !== id),
      // Move orphaned radii to ungrouped in local state
      radii: state.radii.map(r => r.groupId === id ? { ...r, groupId: null } : r)
    }));
  },

  clearAllRadii: async () => {
    const { radii, groups } = get();
    const batch = writeBatch(db);
    let hasUpdates = false;

    // Delete all radii from Firestore if they have a userId
    radii.forEach(r => {
      if (r.userId) {
        batch.delete(doc(db, 'radii', r.id));
        hasUpdates = true;
      }
    });

    // Delete all groups from Firestore if they have a userId
    groups.forEach(g => {
      if (g.userId) {
        batch.delete(doc(db, 'groups', g.id));
        hasUpdates = true;
      }
    });

    if (hasUpdates) {
      await batch.commit();
    }
    
    // Clear local state (optimistic update, though AuthGuard listener will ultimately sync this)
    set({ radii: [], groups: [], selectedRadiusId: null });
  },

  setLocatingMode: (mode) => set({ locatingMode: mode }),
  selectRadius: (id) => set({ selectedRadiusId: id }),
  setMapCenter: (lat, lng) => set({ mapCenter: { lat, lng } }),
  setMapZoom: (zoom) => set({ mapZoom: zoom }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarHeight: (height) => set({ sidebarHeight: Math.max(20, Math.min(90, height)) }), // Clamp between 20% and 90%
  
  toggleMeasurementMode: () => set((state) => ({ 
    isMeasuring: !state.isMeasuring,
    measurementPoints: [] 
  })),

  addMeasurementPoint: (lat, lng) => set((state) => {
    const currentPoints = state.measurementPoints;
    if (currentPoints.length >= 2) {
      // Start new measurement
      return { measurementPoints: [{ lat, lng }] };
    }
    return { measurementPoints: [...currentPoints, { lat, lng }] };
  }),

  clearMeasurement: () => set({ measurementPoints: [] }),

  setIntersections: (intersections) => set({ intersections }),
  toggleIntersectionDisplay: () => set((state) => ({ showIntersections: !state.showIntersections })),
  toggleHideInputRadii: () => set((state) => ({ hideInputRadii: !state.hideInputRadii })),
  toggleFocusOverlap: () => set((state) => ({ focusOverlap: !state.focusOverlap })),

  toggleGroupAnalysis: (groupId: string) => set((state) => ({
    groups: state.groups.map(g => g.id === groupId ? { ...g, showAnalysis: !g.showAnalysis } : g)
  })),

  toggleUngroupedAnalysis: () => set((state) => ({ showUngroupedAnalysis: !state.showUngroupedAnalysis })),
  
  setGeolocationDenied: (denied: boolean) => set({ geolocationDenied: denied }),
  setShowGeolocationWarning: (show) => set({ showGeolocationWarning: show }),
}));