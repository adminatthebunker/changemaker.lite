import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, registerAuthCallbacks } from '@/lib/api';
import type { User, AuthResponse } from '@/types/api';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  errorCode: string | null;
  registrationMessage: string | null;
}

interface AuthActions {
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, inviteCode?: string) => Promise<{ requiresVerification?: boolean }>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  fetchMe: () => Promise<void>;
  hydrate: () => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => void;
  clearAuth: () => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState & AuthActions>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: true,
      error: null,
      errorCode: null,
      registrationMessage: null,

      login: async (email: string, password: string) => {
        set({ error: null, errorCode: null, isLoading: true, registrationMessage: null });
        try {
          const { data } = await api.post<AuthResponse>('/auth/login', {
            email,
            password,
          });
          set({
            user: data.user,
            accessToken: data.accessToken || null,
            refreshToken: data.refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch (err: unknown) {
          const resp = (err as { response?: { data?: { error?: { message?: string; code?: string } } } })?.response?.data?.error;
          const message = resp?.message || 'Login failed';
          const code = resp?.code || null;
          set({ error: message, errorCode: code, isLoading: false });
          throw err;
        }
      },

      register: async (name: string, email: string, password: string, inviteCode?: string) => {
        set({ error: null, errorCode: null, isLoading: true, registrationMessage: null });
        try {
          const { data } = await api.post<AuthResponse>('/auth/register', {
            name,
            email,
            password,
            ...(inviteCode ? { inviteCode } : {}),
          });

          // If verification is required, don't set tokens — user needs to verify email first
          if (data.requiresVerification) {
            set({
              isLoading: false,
              registrationMessage: data.message || 'Please check your email to verify your account',
            });
            return { requiresVerification: true };
          }

          set({
            user: data.user,
            accessToken: data.accessToken || null,
            refreshToken: data.refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
          });
          return {};
        } catch (err: unknown) {
          const resp = (err as { response?: { data?: { error?: { message?: string; code?: string } } } })?.response?.data?.error;
          const message = resp?.message || 'Registration failed';
          const code = resp?.code || null;
          set({ error: message, errorCode: code, isLoading: false });
          throw err;
        }
      },

      logout: async () => {
        const { refreshToken } = get();
        try {
          if (refreshToken) {
            await api.post('/auth/logout', { refreshToken });
          }
        } catch {
          // Ignore logout errors
        }
        get().clearAuth();
      },

      refresh: async () => {
        const { refreshToken } = get();
        if (!refreshToken) {
          get().clearAuth();
          return;
        }
        try {
          const { data } = await api.post<AuthResponse>('/auth/refresh', {
            refreshToken,
          });
          set({
            user: data.user,
            accessToken: data.accessToken || null,
            refreshToken: data.refreshToken || null,
            isAuthenticated: true,
          });
        } catch {
          get().clearAuth();
        }
      },

      fetchMe: async () => {
        try {
          const { data } = await api.get<User>('/auth/me');
          set({ user: data, isAuthenticated: true, isLoading: false });
        } catch (err: unknown) {
          // Suppress console logging for expected 401 errors (unauthenticated users)
          const is401 = (err as { response?: { status?: number } })?.response?.status === 401;
          if (!is401) {
            console.error('Unexpected auth error:', err);
          }
          get().clearAuth();
        }
      },

      hydrate: async () => {
        const { accessToken } = get();
        if (!accessToken) {
          set({ isLoading: false });
          return;
        }
        try {
          await get().fetchMe();
        } catch {
          set({ isLoading: false });
        }
      },

      setTokens: (accessToken: string, refreshToken: string) => {
        set({ accessToken, refreshToken });
      },

      clearAuth: () => {
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isAuthenticated: false,
          isLoading: false,
          error: null,
          errorCode: null,
          registrationMessage: null,
        });
      },

      clearError: () => {
        set({ error: null, errorCode: null, registrationMessage: null });
      },
    }),
    {
      name: 'cml-auth',
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
    }
  )
);

// Register callbacks for the API interceptor (breaks circular dependency)
registerAuthCallbacks({
  getTokens: () => {
    const state = useAuthStore.getState();
    return {
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
    };
  },
  onTokenRefresh: (accessToken, refreshToken) => {
    useAuthStore.getState().setTokens(accessToken, refreshToken);
  },
  onAuthFailure: () => {
    useAuthStore.getState().clearAuth();
    window.location.href = '/login';
  },
});
