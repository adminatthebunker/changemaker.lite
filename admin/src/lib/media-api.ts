import axios from 'axios';
import { getAuthCallbacks } from './api';
import type { AuthResponse } from '@/types/api';

// Base URL: /media (Vite proxy → Fastify 4100)
export const mediaApi = axios.create({
  baseURL: '/media',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach Bearer token from auth store
mediaApi.interceptors.request.use(
  (config) => {
    const callbacks = getAuthCallbacks();
    const { accessToken } = callbacks.getTokens();
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle 401 with token refresh
let mediaRefreshPromise: Promise<AuthResponse> | null = null;

mediaApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const errorCode = error.response?.data?.error?.code;

    // Handle 401 errors with proper error code checking
    if (
      error.response?.status === 401 &&
      (errorCode === 'INVALID_TOKEN' || errorCode === 'AUTH_REQUIRED') &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      const callbacks = getAuthCallbacks();
      const { refreshToken } = callbacks.getTokens();

      // No refresh token available - fail immediately
      if (!refreshToken) {
        callbacks.onAuthFailure();
        return Promise.reject(error);
      }

      try {
        // Use shared refresh promise to prevent concurrent refreshes
        if (!mediaRefreshPromise) {
          // Import main API client dynamically to avoid circular dependency
          const { api } = await import('./api');

          mediaRefreshPromise = api
            .post<AuthResponse>('/auth/refresh', { refreshToken })
            .then((res) => res.data)
            .finally(() => {
              mediaRefreshPromise = null;
            });
        }

        const data = await mediaRefreshPromise;

        // Update tokens in auth store via callback
        callbacks.onTokenRefresh(data.accessToken!, data.refreshToken!);

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
        return mediaApi(originalRequest);
      } catch (refreshError) {
        // Refresh failed - clear auth state and trigger redirect
        callbacks.onAuthFailure();
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);
