import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { jwtDecode } from 'jwt-decode';

interface JwtPayload {
  id: string;
  email: string;
  role: string;
  exp: number;
}

interface MediaAuthState {
  isAuthenticated: boolean;
  isApproved: boolean; // True if NOT a USER or TEMP role
  user: {
    id: string;
    email: string;
    role: string;
  } | null;
}

interface MediaAuthContextValue extends MediaAuthState {
  checkAuth: () => void; // Re-check auth state (e.g., after login)
}

const MediaAuthContext = createContext<MediaAuthContextValue | undefined>(undefined);

export function useMediaAuth() {
  const context = useContext(MediaAuthContext);
  if (!context) {
    throw new Error('useMediaAuth must be used within MediaAuthProvider');
  }
  return context;
}

interface MediaAuthProviderProps {
  children: ReactNode;
}

export function MediaAuthProvider({ children }: MediaAuthProviderProps) {
  const [authState, setAuthState] = useState<MediaAuthState>({
    isAuthenticated: false,
    isApproved: false,
    user: null,
  });

  const checkAuth = () => {
    const token = localStorage.getItem('accessToken');

    if (!token) {
      setAuthState({
        isAuthenticated: false,
        isApproved: false,
        user: null,
      });
      return;
    }

    try {
      // Decode JWT to extract user info
      const decoded = jwtDecode<JwtPayload>(token);

      // Check if token is expired
      const now = Date.now() / 1000;
      if (decoded.exp < now) {
        // Token expired
        localStorage.removeItem('accessToken');
        setAuthState({
          isAuthenticated: false,
          isApproved: false,
          user: null,
        });
        return;
      }

      // Approved means NOT a USER or TEMP role
      const isApproved = !['USER', 'TEMP'].includes(decoded.role);

      setAuthState({
        isAuthenticated: true,
        isApproved,
        user: {
          id: decoded.id,
          email: decoded.email,
          role: decoded.role,
        },
      });
    } catch (error) {
      console.error('Failed to decode JWT:', error);
      localStorage.removeItem('accessToken');
      setAuthState({
        isAuthenticated: false,
        isApproved: false,
        user: null,
      });
    }
  };

  // Check auth on mount
  useEffect(() => {
    checkAuth();

    // Listen for storage events (e.g., login in another tab)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'accessToken') {
        checkAuth();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const value: MediaAuthContextValue = {
    ...authState,
    checkAuth,
  };

  return (
    <MediaAuthContext.Provider value={value}>
      {children}
    </MediaAuthContext.Provider>
  );
}
