/**
 * API Configuration with runtime environment detection
 *
 * This allows the same build to work in both development and production:
 * - localhost:3080 -> uses localhost:3001 API
 * - production domain -> uses production API URL from env vars
 */

// Build-time API URL from environment (used for production)
const VITE_API_URL = import.meta.env.VITE_API_URL || '';

/**
 * Get the appropriate API base URL based on current hostname
 *
 * For SSE/EventSource connections that need absolute URLs,
 * this detects if we're running locally and uses the local API.
 */
export function getApiBaseUrl(): string {
  const hostname = window.location.hostname;

  // Local development detection
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    // Use local API for development
    return 'http://localhost:3001';
  }

  // Production: use the configured API URL or same-origin
  return VITE_API_URL;
}

/**
 * API base URL - use this for fetch calls that need absolute URLs
 * For relative fetch calls, just use '/api/...' directly
 */
export const API_BASE = getApiBaseUrl();
