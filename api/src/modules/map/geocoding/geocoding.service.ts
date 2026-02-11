import { GeocodeProvider } from '@prisma/client';
import { env } from '../../../config/env';
import { logger } from '../../../utils/logger';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  confidence: number;
  provider: GeocodeProvider;
  formattedAddress?: string;
}

export interface ReverseGeocodeResult {
  address: string;
  city?: string;
  province?: string;
  country?: string;
}

interface ProviderResult {
  latitude: number;
  longitude: number;
  rawConfidence: number;
  formattedAddress?: string;
  provider: GeocodeProvider;
}

// In-memory cache with 24hr TTL
const geocodeCache = new Map<string, { result: GeocodeResult; expiresAt: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Address abbreviation expansions
const abbreviations: Record<string, string> = {
  'St': 'Street', 'Ave': 'Avenue', 'Blvd': 'Boulevard', 'Dr': 'Drive',
  'Rd': 'Road', 'Ln': 'Lane', 'Ct': 'Court', 'Pl': 'Place',
  'Cres': 'Crescent', 'Terr': 'Terrace', 'Hwy': 'Highway',
  'NW': 'Northwest', 'NE': 'Northeast', 'SW': 'Southwest', 'SE': 'Southeast',
  'N': 'North', 'S': 'South', 'E': 'East', 'W': 'West',
};

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, ' ');
}

function expandAbbreviations(address: string): string {
  let expanded = address;
  for (const [abbr, full] of Object.entries(abbreviations)) {
    expanded = expanded.replace(new RegExp(`\\b${abbr}\\b`, 'g'), full);
  }
  return expanded;
}

function calculateValidationScore(input: string, returned: string | undefined): number {
  if (!returned) return 50;
  const inputParts = input.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const returnedLower = returned.toLowerCase();
  let matches = 0;
  for (const part of inputParts) {
    if (part.length > 2 && returnedLower.includes(part)) matches++;
  }
  return inputParts.length > 0 ? Math.round((matches / inputParts.length) * 100) : 50;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function geocodeNominatim(address: string): Promise<ProviderResult | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ChangemakerLite/2.0 (contact@cmlite.org)' },
    });
    if (!res.ok) return null;
    const data = await res.json() as Array<{ lat: string; lon: string; display_name: string; importance: number }>;
    if (!data.length) return null;
    const item = data[0]!;
    return {
      latitude: parseFloat(item.lat),
      longitude: parseFloat(item.lon),
      rawConfidence: Math.round((item.importance ?? 0.5) * 100),
      formattedAddress: item.display_name,
      provider: GeocodeProvider.NOMINATIM,
    };
  } catch (err) {
    logger.warn('Nominatim geocode failed:', err);
    return null;
  }
}

async function geocodeArcGIS(address: string): Promise<ProviderResult | null> {
  try {
    const url = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(address)}&f=json&maxLocations=1`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json() as { candidates: Array<{ location: { x: number; y: number }; score: number; address: string }> };
    if (!data.candidates?.length) return null;
    const item = data.candidates[0]!;
    return {
      latitude: item.location.y,
      longitude: item.location.x,
      rawConfidence: Math.round(item.score),
      formattedAddress: item.address,
      provider: GeocodeProvider.ARCGIS,
    };
  } catch (err) {
    logger.warn('ArcGIS geocode failed:', err);
    return null;
  }
}

async function geocodePhoton(address: string): Promise<ProviderResult | null> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json() as { features: Array<{ geometry: { coordinates: number[] }; properties: { name?: string; street?: string; city?: string; state?: string; country?: string; osm_value?: string } }> };
    if (!data.features?.length) return null;
    const feat = data.features[0]!;
    const coords = feat.geometry.coordinates;
    const props = feat.properties;
    const formatted = [props.name, props.street, props.city, props.state, props.country].filter(Boolean).join(', ');
    return {
      latitude: coords[1]!,
      longitude: coords[0]!,
      rawConfidence: 65, // Photon doesn't provide confidence
      formattedAddress: formatted || undefined,
      provider: GeocodeProvider.PHOTON,
    };
  } catch (err) {
    logger.warn('Photon geocode failed:', err);
    return null;
  }
}

async function geocodeMapbox(address: string): Promise<ProviderResult | null> {
  if (!env.MAPBOX_API_KEY) return null;
  try {
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?access_token=${env.MAPBOX_API_KEY}&limit=1`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json() as { features: Array<{ center: number[]; relevance: number; place_name: string }> };
    if (!data.features?.length) return null;
    const feat = data.features[0]!;
    return {
      latitude: feat.center[1]!,
      longitude: feat.center[0]!,
      rawConfidence: Math.round((feat.relevance ?? 0.5) * 100),
      formattedAddress: feat.place_name,
      provider: GeocodeProvider.MAPBOX,
    };
  } catch (err) {
    logger.warn('Mapbox geocode failed:', err);
    return null;
  }
}

export const geocodingService = {
  async geocode(address: string): Promise<GeocodeResult | null> {
    // Check cache
    const cacheKey = normalizeAddress(address);
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }

    // Try address variations
    const variations = [address, expandAbbreviations(address)];
    // Remove duplicates
    const uniqueVariations = [...new Set(variations.map((v) => v.trim()))];

    const providers = [geocodeNominatim, geocodeArcGIS, geocodePhoton, geocodeMapbox];

    for (const variation of uniqueVariations) {
      for (const provider of providers) {
        const result = await provider(variation);
        if (result) {
          const validationScore = calculateValidationScore(address, result.formattedAddress);
          const combinedConfidence = Math.round((result.rawConfidence + validationScore) / 2);

          const geocodeResult: GeocodeResult = {
            latitude: result.latitude,
            longitude: result.longitude,
            confidence: combinedConfidence,
            provider: result.provider,
            formattedAddress: result.formattedAddress,
          };

          // Cache the result
          geocodeCache.set(cacheKey, {
            result: geocodeResult,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });

          if (combinedConfidence >= 85) {
            return geocodeResult;
          }

          // If confidence is decent but not great, keep looking
          // but store as best so far
          let bestResult = geocodeResult;

          // Try remaining providers for this variation
          const providerIndex = providers.indexOf(provider);
          for (let i = providerIndex + 1; i < providers.length; i++) {
            await sleep(env.GEOCODING_RATE_LIMIT_MS);
            const altResult = await providers[i]!(variation);
            if (altResult) {
              const altValidation = calculateValidationScore(address, altResult.formattedAddress);
              const altConfidence = Math.round((altResult.rawConfidence + altValidation) / 2);
              if (altConfidence > bestResult.confidence) {
                bestResult = {
                  latitude: altResult.latitude,
                  longitude: altResult.longitude,
                  confidence: altConfidence,
                  provider: altResult.provider,
                  formattedAddress: altResult.formattedAddress,
                };
              }
              if (altConfidence >= 85) break;
            }
          }

          geocodeCache.set(cacheKey, {
            result: bestResult,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });

          return bestResult;
        }

        await sleep(env.GEOCODING_RATE_LIMIT_MS);
      }
    }

    return null;
  },

  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ChangemakerLite/2.0 (contact@cmlite.org)' },
      });
      if (!res.ok) return null;
      const data = await res.json() as {
        display_name: string;
        address?: { city?: string; town?: string; village?: string; state?: string; country?: string };
      };
      return {
        address: data.display_name,
        city: data.address?.city || data.address?.town || data.address?.village,
        province: data.address?.state,
        country: data.address?.country,
      };
    } catch (err) {
      logger.warn('Reverse geocode failed:', err);
      return null;
    }
  },

  async search(query: string, limit: number = 5): Promise<Array<{
    latitude: number;
    longitude: number;
    displayName: string;
    type: string;
    provider: string;
  }>> {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=${limit}&addressdetails=1`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ChangemakerLite/2.0 (contact@cmlite.org)' },
      });
      if (!res.ok) return [];
      const data = await res.json() as Array<{
        lat: string; lon: string; display_name: string; type: string; class: string;
      }>;
      return data.map((item) => ({
        latitude: parseFloat(item.lat),
        longitude: parseFloat(item.lon),
        displayName: item.display_name,
        type: item.type || item.class || 'place',
        provider: 'nominatim',
      }));
    } catch (err) {
      logger.warn('Nominatim search failed:', err);
      return [];
    }
  },

  clearCache() {
    geocodeCache.clear();
  },
};
