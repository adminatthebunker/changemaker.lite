import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useAuth } from './AuthContext';

type AgeVerificationMode = 'none' | 'challenge' | 'verified';

interface AgeVerificationContextType {
  mode: AgeVerificationMode;
  isVerified: boolean;
  isLoading: boolean;
  acceptChallenge: () => void;
  showVerificationModal: boolean;
}

const AgeVerificationContext = createContext<AgeVerificationContextType | null>(null);

const STORAGE_KEY = 'age-verification-accepted';
const EXPIRY_DAYS = 30;

export function AgeVerificationProvider({ children }: { children: ReactNode }) {
  const { isApproved, isLoading: authLoading } = useAuth();
  const [mode, setMode] = useState<AgeVerificationMode>('none');
  const [isLoading, setIsLoading] = useState(true);
  const [challengeAccepted, setChallengeAccepted] = useState(false);

  // Check localStorage for challenge acceptance on mount
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const { timestamp } = JSON.parse(stored);
        const expiryTime = EXPIRY_DAYS * 24 * 60 * 60 * 1000;
        if (Date.now() - timestamp < expiryTime) {
          setChallengeAccepted(true);
        } else {
          localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  // Fetch age verification mode from API
  useEffect(() => {
    fetch('/api/public/age-verification-mode')
      .then(res => res.json())
      .then(data => {
        setMode(data.mode || 'none');
      })
      .catch(() => {
        setMode('none');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  const acceptChallenge = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ timestamp: Date.now() }));
    setChallengeAccepted(true);
  };

  // Determine if user is verified based on mode
  const isVerified = (() => {
    if (mode === 'none') return true;
    if (mode === 'challenge') return challengeAccepted;
    if (mode === 'verified') return isApproved;
    return false;
  })();

  // Show modal if not verified and not loading
  const showVerificationModal = !isLoading && !authLoading && !isVerified;

  return (
    <AgeVerificationContext.Provider value={{
      mode,
      isVerified,
      isLoading: isLoading || authLoading,
      acceptChallenge,
      showVerificationModal,
    }}>
      {children}
    </AgeVerificationContext.Provider>
  );
}

export function useAgeVerification() {
  const context = useContext(AgeVerificationContext);
  if (!context) {
    throw new Error('useAgeVerification must be used within AgeVerificationProvider');
  }
  return context;
}
