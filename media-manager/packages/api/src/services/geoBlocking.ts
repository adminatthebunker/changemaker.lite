/**
 * Geo-Blocking Service
 *
 * Provides configurable geo-blocking to restrict access based on country, region, or city.
 * Supports both blocklist (default allow) and allowlist (default deny) modes.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import type { GeoBlockingMode } from '../db/schema.js';

// In-memory cache for geo-blocking configuration
let cachedMode: GeoBlockingMode = 'disabled';
let cachedRules: Array<{ country: string; region: string | null; city: string | null }> = [];
let cacheLoadedAt: number = 0;
const CACHE_TTL = 60000; // 1 minute

/**
 * Load geo-blocking configuration from database into cache
 */
export async function loadGeoBlockingConfig(): Promise<void> {
  try {
    // Load mode from appSettings
    const modeSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'geo_blocking_mode'),
    });
    cachedMode = (modeSetting?.value as GeoBlockingMode) || 'disabled';

    // Load rules
    const rules = await db.select({
      country: schema.geoBlockingRules.country,
      region: schema.geoBlockingRules.region,
      city: schema.geoBlockingRules.city,
    }).from(schema.geoBlockingRules);

    cachedRules = rules;
    cacheLoadedAt = Date.now();

    console.log(`Geo-blocking loaded: mode=${cachedMode}, rules=${cachedRules.length}`);
  } catch (error) {
    console.error('Failed to load geo-blocking config:', error);
    // Keep existing cache on error
  }
}

/**
 * Invalidate the geo-blocking cache (force reload on next check)
 */
export function invalidateGeoBlockingCache(): void {
  cacheLoadedAt = 0; // Force reload on next check
}

/**
 * Get the current geo-blocking mode
 */
export function getGeoBlockingMode(): GeoBlockingMode {
  return cachedMode;
}

/**
 * Check if a location is blocked based on current geo-blocking configuration
 *
 * @param country - ISO Alpha-2 country code (e.g., 'US')
 * @param region - State/province code (e.g., 'CA')
 * @param city - City name
 * @returns Object with blocked status and optional reason
 */
export async function isGeoBlocked(
  country: string | null,
  region: string | null,
  city: string | null
): Promise<{ blocked: boolean; reason?: string }> {
  // Refresh cache if stale
  if (Date.now() - cacheLoadedAt > CACHE_TTL) {
    await loadGeoBlockingConfig();
  }

  // If disabled, allow all
  if (cachedMode === 'disabled') {
    return { blocked: false };
  }

  // Unknown location handling
  if (!country) {
    // Blocklist mode: allow unknown locations (can't block what you don't know)
    // Allowlist mode: block unknown locations (only known allowed regions pass)
    return cachedMode === 'allowlist'
      ? { blocked: true, reason: 'Unknown location' }
      : { blocked: false };
  }

  // Check if location matches any rule
  // Rules are hierarchical: country -> region -> city
  // A rule matches if all non-null fields in the rule match the location
  const matchesRule = cachedRules.some(rule => {
    // Country must always match
    if (rule.country !== country) return false;

    // If rule specifies region, it must match
    if (rule.region && rule.region !== region) return false;

    // If rule specifies city, it must match
    if (rule.city && rule.city !== city) return false;

    return true;
  });

  if (cachedMode === 'blocklist') {
    // Blocklist mode: blocked if matches a rule
    return matchesRule
      ? {
          blocked: true,
          reason: `Region blocked: ${country}${region ? '/' + region : ''}${city ? '/' + city : ''}`
        }
      : { blocked: false };
  } else {
    // Allowlist mode: blocked if does NOT match any rule
    return matchesRule
      ? { blocked: false }
      : { blocked: true, reason: `Region not allowed: ${country}` };
  }
}

/**
 * Check if geo-blocking is enabled (any mode other than 'disabled')
 */
export function isGeoBlockingEnabled(): boolean {
  return cachedMode !== 'disabled';
}
