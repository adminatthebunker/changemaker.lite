/**
 * GeoIP lookup service using MaxMind GeoLite2 database
 *
 * Uses geolite2-redist which redistributes the GeoLite2 databases under CC BY-SA 4.0.
 * No MaxMind account needed - databases are automatically downloaded and updated.
 *
 * This is an optional service - the API will function without it.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let reader: any = null;
let initPromise: Promise<void> | null = null;

export interface GeoLocation {
  country: string | null;       // ISO code: 'US'
  countryName: string | null;   // 'United States'
  region: string | null;        // 'CA'
  city: string | null;          // 'Los Angeles'
  timezone: string | null;      // 'America/Los_Angeles'
  latitude: number | null;
  longitude: number | null;
}

/**
 * Initialize the GeoIP database reader
 * Uses geolite2-redist which auto-downloads and updates the database.
 */
export async function initGeoIP(): Promise<void> {
  // Avoid double initialization
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      // Dynamic imports to handle ESM compatibility issues
      const geolite2Module = await import('geolite2-redist');
      const maxmindModule = await import('maxmind');

      // Handle both default and named exports
      const geolite2 = geolite2Module.default || geolite2Module;
      const maxmind = maxmindModule.default || maxmindModule;

      if (typeof geolite2.open === 'function') {
        // v3 API: geolite2.open(dbName, readerFactory)
        reader = await geolite2.open(
          'GeoLite2-City',
          (path: string) => maxmind.open(path)
        );
        console.log('GeoIP database loaded successfully');
      } else {
        console.warn('GeoIP: geolite2-redist API not compatible');
        reader = null;
      }
    } catch (error) {
      console.warn('GeoIP database load failed:', error);
      console.warn('Session geographic data will not be available.');
      reader = null;
    }
  })();

  return initPromise;
}

/**
 * Shutdown the GeoIP service (cleanup)
 */
export function shutdownGeoIP(): void {
  if (reader) {
    try {
      reader.close?.();
    } catch {
      // Ignore close errors
    }
  }
  reader = null;
  initPromise = null;
}

/**
 * Look up geographic information for an IP address
 * @param ip - The IP address to look up
 * @returns GeoLocation data or null if lookup fails
 */
export function lookupIP(ip: string): GeoLocation | null {
  if (!reader) return null;

  try {
    // Handle IPv6 localhost
    const normalizedIP = ip === '::1' ? '127.0.0.1' : ip;

    // Handle IPv4-mapped IPv6 addresses (e.g., ::ffff:192.168.1.1)
    const cleanIP = normalizedIP.replace(/^::ffff:/, '');

    const result = reader.get(cleanIP);
    if (!result) return null;

    return {
      country: result.country?.iso_code ?? null,
      countryName: result.country?.names?.en ?? null,
      region: result.subdivisions?.[0]?.iso_code ?? null,
      city: result.city?.names?.en ?? null,
      timezone: result.location?.time_zone ?? null,
      latitude: result.location?.latitude ?? null,
      longitude: result.location?.longitude ?? null,
    };
  } catch {
    // Invalid or private IP addresses will throw
    return null;
  }
}

/**
 * Check if GeoIP service is available
 */
export function isGeoIPAvailable(): boolean {
  return reader !== null;
}
