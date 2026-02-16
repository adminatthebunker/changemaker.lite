import { createContext, useContext, useState, useEffect, useMemo, useCallback, ReactNode } from 'react';

interface SFWContextType {
  sfwMode: boolean;
  toggleSFWMode: () => void;
  setSfwMode: (enabled: boolean) => void;
}

const SFWContext = createContext<SFWContextType | null>(null);

const STORAGE_KEY = 'sfw-mode-enabled';

export function SFWProvider({ children }: { children: ReactNode }) {
  const [sfwMode, setSfwModeState] = useState(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'true';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(sfwMode));
  }, [sfwMode]);

  const toggleSFWMode = useCallback(() => {
    setSfwModeState(prev => !prev);
  }, []);

  const setSfwMode = useCallback((enabled: boolean) => {
    setSfwModeState(enabled);
  }, []);

  // Memoize context value to prevent unnecessary re-renders of consumers
  const value = useMemo(() => ({ sfwMode, toggleSFWMode, setSfwMode }), [sfwMode, toggleSFWMode, setSfwMode]);

  return (
    <SFWContext.Provider value={value}>
      {children}
    </SFWContext.Provider>
  );
}

export function useSFWMode() {
  const context = useContext(SFWContext);
  if (!context) {
    throw new Error('useSFWMode must be used within a SFWProvider');
  }
  return context;
}
