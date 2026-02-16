import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface SFWContextType {
  sfwMode: boolean;
  toggleSFWMode: () => void;
}

const SFWContext = createContext<SFWContextType | null>(null);

const STORAGE_KEY = 'sfw-mode-enabled';

export function SFWProvider({ children }: { children: ReactNode }) {
  const [sfwMode, setSfwMode] = useState(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'true';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(sfwMode));
  }, [sfwMode]);

  const toggleSFWMode = () => {
    setSfwMode(prev => !prev);
  };

  return (
    <SFWContext.Provider value={{ sfwMode, toggleSFWMode }}>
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
