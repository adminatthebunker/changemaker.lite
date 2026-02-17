import axios from 'axios';
import type { AuthResponse } from '@/types/api';

export const api = axios.create({
  baseURL: '/api',
});

// Token accessor — set by auth store on init to break circular dependency
let getTokens: () => { accessToken: string | null; refreshToken: string | null } =
  () => ({ accessToken: null, refreshToken: null });
let onTokenRefresh: (accessToken: string, refreshToken: string) => void = () => {};
let onAuthFailure: () => void = () => {};

export function registerAuthCallbacks(callbacks: {
  getTokens: typeof getTokens;
  onTokenRefresh: typeof onTokenRefresh;
  onAuthFailure: typeof onAuthFailure;
}) {
  getTokens = callbacks.getTokens;
  onTokenRefresh = callbacks.onTokenRefresh;
  onAuthFailure = callbacks.onAuthFailure;
}

// Helper to get current callbacks (for use in other API clients)
export function getAuthCallbacks() {
  return { getTokens, onTokenRefresh, onAuthFailure };
}

// Request interceptor: attach access token
api.interceptors.request.use((config) => {
  const { accessToken } = getTokens();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// Response interceptor: handle 401 with token refresh
let refreshPromise: Promise<AuthResponse> | null = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const errorCode = error.response?.data?.error?.code;

    if (
      error.response?.status === 401 &&
      (errorCode === 'INVALID_TOKEN' || errorCode === 'AUTH_REQUIRED') &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      const { refreshToken } = getTokens();
      if (!refreshToken) {
        onAuthFailure();
        return Promise.reject(error);
      }

      try {
        if (!refreshPromise) {
          refreshPromise = api
            .post<AuthResponse>('/auth/refresh', { refreshToken })
            .then((res) => res.data)
            .finally(() => {
              refreshPromise = null;
            });
        }

        const data = await refreshPromise;
        onTokenRefresh(data.accessToken!, data.refreshToken!);

        originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(originalRequest);
      } catch {
        onAuthFailure();
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);
