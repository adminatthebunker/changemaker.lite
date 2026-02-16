/**
 * State persistence hook for tab selections
 * Generic utilities for localStorage-based state persistence
 */

// Helper to save to localStorage with error handling
export const saveToLocalStorage = (key: string, data: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn('Failed to save to localStorage:', err);
  }
};

// Helper to load from localStorage with error handling
export const loadFromLocalStorage = <T>(key: string): T | null => {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch (err) {
    console.warn('Failed to load from localStorage:', err);
    return null;
  }
};

// Helper to remove from localStorage
export const removeFromLocalStorage = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('Failed to remove from localStorage:', err);
  }
};

// ========================
// Fractal Tab State
// ========================

const FRACTAL_TAB_KEY = 'fractal-main-tab';

export type FractalTab = 'digest' | 'abstract' | 'clip' | 'faces' | 'create' | 'ai';

export const loadFractalTab = (): FractalTab => {
  // Load as string to handle legacy values
  const stored = loadFromLocalStorage<string>(FRACTAL_TAB_KEY);
  // Handle legacy tabs by migrating to 'digest'
  if (stored === 'story' || stored === 'captions' || stored === 'segments') {
    return 'digest';
  }
  // Handle legacy anime tabs by migrating to 'ai'
  if (stored === 'anime' || stored === 'gan-anime') {
    return 'ai';
  }
  if (stored && ['digest', 'abstract', 'clip', 'faces', 'create', 'ai'].includes(stored)) {
    return stored as FractalTab;
  }
  return 'digest';
};

export const saveFractalTab = (tab: FractalTab): void => {
  saveToLocalStorage(FRACTAL_TAB_KEY, tab);
};

// ========================
// Trust & Safety Tab State
// ========================

const TRUST_SAFETY_TAB_KEY = 'trust-safety-tab';

export type TrustSafetyTab = 'comments' | 'reports' | 'geo' | 'sessions';

export const loadTrustSafetyTab = (): TrustSafetyTab => {
  const stored = loadFromLocalStorage<string>(TRUST_SAFETY_TAB_KEY);
  if (stored && ['comments', 'reports', 'geo', 'sessions'].includes(stored)) {
    return stored as TrustSafetyTab;
  }
  return 'comments';
};

export const saveTrustSafetyTab = (tab: TrustSafetyTab): void => {
  saveToLocalStorage(TRUST_SAFETY_TAB_KEY, tab);
};
