import { useCallback } from 'react';
import { useDeviceId } from './useDeviceId';

interface FetchOptions extends RequestInit {
  skipDeviceId?: boolean;
  skipAuth?: boolean;
  skipCache?: boolean;
  _isRetry?: boolean;
}

// Module-level caches for request deduplication
const requestCache = new Map<string, { data: unknown; timestamp: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const CACHE_TTL_MS = 30000; // 30 seconds - media listings rarely change

// Attempt to refresh the access token
async function tryRefreshToken(): Promise<boolean> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    return false;
  }

  try {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (response.ok) {
      const data = await response.json();
      localStorage.setItem('accessToken', data.accessToken);
      return true;
    }
  } catch {
    // Refresh failed
  }

  // Clear tokens on failure
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  return false;
}

export function useApi() {
  const { deviceId } = useDeviceId();

  const apiFetch = useCallback(
    async <T>(url: string, options: FetchOptions = {}): Promise<T> => {
      const { skipDeviceId, skipAuth, skipCache, _isRetry, ...fetchOptions } = options;

      // Only cache GET requests
      const isGet = !fetchOptions.method || fetchOptions.method === 'GET';
      const cacheKey = isGet && !skipCache ? url : null;

      // Check cache for GET requests
      if (cacheKey) {
        const cached = requestCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
          return cached.data as T;
        }

        // Check for in-flight request to deduplicate
        const inFlight = inFlightRequests.get(cacheKey);
        if (inFlight) {
          return inFlight as Promise<T>;
        }
      }

      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        ...fetchOptions.headers,
      };

      if (!skipDeviceId && deviceId) {
        (headers as Record<string, string>)['X-Device-ID'] = deviceId;
      }

      // Add auth header if token exists
      if (!skipAuth) {
        const token = localStorage.getItem('accessToken');
        if (token) {
          (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
        }
      }

      const fetchPromise = (async () => {
        const response = await fetch(url, {
          ...fetchOptions,
          headers,
        });

        // Handle 401 - try to refresh token and retry once
        if (response.status === 401 && !skipAuth && !_isRetry) {
          const refreshed = await tryRefreshToken();
          if (refreshed) {
            // Retry with new token (skip cache to get fresh data)
            return apiFetch<T>(url, { ...options, _isRetry: true, skipCache: true });
          }
          throw new Error('Session expired. Please log in again.');
        }

        if (!response.ok) {
          const error = await response.json().catch(() => ({ error: 'Request failed' }));
          throw new Error(error.error || 'Request failed');
        }

        const data = await response.json();

        // Cache successful GET responses
        if (cacheKey) {
          requestCache.set(cacheKey, { data, timestamp: Date.now() });
        }

        return data;
      })();

      // Track in-flight request for deduplication
      if (cacheKey) {
        inFlightRequests.set(cacheKey, fetchPromise);
        fetchPromise.finally(() => {
          inFlightRequests.delete(cacheKey);
        });
      }

      return fetchPromise as Promise<T>;
    },
    [deviceId]
  );

  const get = useCallback(
    <T>(url: string) => apiFetch<T>(url, { method: 'GET' }),
    [apiFetch]
  );

  const post = useCallback(
    <T>(url: string, body?: unknown) =>
      apiFetch<T>(url, {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      }),
    [apiFetch]
  );

  const put = useCallback(
    <T>(url: string, body?: unknown) =>
      apiFetch<T>(url, {
        method: 'PUT',
        body: body ? JSON.stringify(body) : undefined,
      }),
    [apiFetch]
  );

  const del = useCallback(
    <T>(url: string) => apiFetch<T>(url, { method: 'DELETE' }),
    [apiFetch]
  );

  // Invalidate cache entries matching a URL pattern
  const invalidateCache = useCallback((urlPattern?: string) => {
    if (urlPattern) {
      for (const key of requestCache.keys()) {
        if (key.includes(urlPattern)) {
          requestCache.delete(key);
        }
      }
    } else {
      requestCache.clear();
    }
  }, []);

  return { apiFetch, get, post, put, del, deviceId, invalidateCache };
}
