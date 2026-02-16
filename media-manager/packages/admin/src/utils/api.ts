/**
 * API utility functions for authenticated requests with automatic token refresh
 */

// Track if we're currently refreshing to prevent concurrent refresh attempts
let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

/**
 * Get authorization headers with Bearer token from localStorage
 */
export const getAuthHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('accessToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Attempt to refresh the access token using the refresh token
 * Returns true if successful, false if refresh failed
 */
async function refreshAccessToken(): Promise<boolean> {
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

    // Refresh failed - clear tokens
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    return false;
  } catch {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    return false;
  }
}

/**
 * Get a fresh token, using mutex to prevent concurrent refresh attempts
 */
async function ensureFreshToken(): Promise<boolean> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = refreshAccessToken().finally(() => {
    isRefreshing = false;
    refreshPromise = null;
  });

  return refreshPromise;
}

/**
 * Internal fetch wrapper that handles 401 errors with automatic token refresh
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  isRetry = false
): Promise<Response> {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...options.headers,
    },
  });

  // If we get a 401 and this isn't already a retry, try to refresh the token
  if (response.status === 401 && !isRetry) {
    const refreshed = await ensureFreshToken();
    if (refreshed) {
      // Retry the original request with the new token
      return fetchWithRetry(url, options, true);
    }
    // Refresh failed - redirect to login
    window.location.href = '/login';
  }

  return response;
}

/**
 * Typed fetch wrapper with automatic auth headers, JSON parsing, and token refresh
 */
export const fetchApi = async <T>(
  url: string,
  options: RequestInit = {}
): Promise<T> => {
  const response = await fetchWithRetry(url, options);

  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }

  return response.json();
};

/**
 * Typed fetch wrapper for JSON POST/PUT requests
 */
export const fetchApiJson = async <T>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body: unknown,
  options: RequestInit = {}
): Promise<T> => {
  return fetchApi<T>(url, {
    method,
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: JSON.stringify(body),
  });
};
