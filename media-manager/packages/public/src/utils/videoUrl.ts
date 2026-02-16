/**
 * Returns the video server base URL based on the current environment.
 *
 * - In production (hornycurator.org): uses https://videos.hornycurator.org
 * - In local development: uses http://localhost:8081
 * - Falls back to VITE_VIDEO_URL env var if set
 */
export function getVideoBaseUrl(): string {
  // Check if we're in production based on hostname
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  // Production: use the videos subdomain
  if (hostname === 'hornycurator.org' || hostname.endsWith('.hornycurator.org')) {
    return 'https://videos.hornycurator.org';
  }

  // Development or other environments: use env var or localhost fallback
  return import.meta.env.VITE_VIDEO_URL || 'http://localhost:8081';
}

// Export a constant for components that need it at module load time
// This works because the hostname is available immediately in the browser
export const VIDEO_BASE_URL = getVideoBaseUrl();
