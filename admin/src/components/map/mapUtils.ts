import type { Location, SupportLevel } from '@/types/api';
import { SUPPORT_LEVEL_COLORS } from '@/types/api';

export const NO_LEVEL_COLOR = '#3498db';

export function getMarkerColor(level: SupportLevel | null): string {
  if (!level) return NO_LEVEL_COLOR;
  return SUPPORT_LEVEL_COLORS[level] ?? NO_LEVEL_COLOR;
}

export interface LocationGroup {
  latitude: number;
  longitude: number;
  locations: Location[];
  isMultiUnit: boolean;
  dominantLevel: SupportLevel | null;
}

export function groupLocations(locations: Location[]): LocationGroup[] {
  const groups = new Map<string, Location[]>();

  for (const loc of locations) {
    if (loc.latitude == null || loc.longitude == null) continue;
    const key = `${parseFloat(loc.latitude).toFixed(6)},${parseFloat(loc.longitude).toFixed(6)}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(loc);
    } else {
      groups.set(key, [loc]);
    }
  }

  return Array.from(groups.entries()).map(([key, locs]) => {
    const [lat, lng] = key.split(',');
    const levelCounts: Record<string, number> = {};
    for (const loc of locs) {
      const level = loc.supportLevel || 'NONE';
      levelCounts[level] = (levelCounts[level] || 0) + 1;
    }
    let dominant: SupportLevel | null = null;
    let maxCount = 0;
    for (const [level, count] of Object.entries(levelCounts)) {
      if (count > maxCount) {
        maxCount = count;
        dominant = level === 'NONE' ? null : (level as SupportLevel);
      }
    }

    return {
      latitude: parseFloat(lat!),
      longitude: parseFloat(lng!),
      locations: locs,
      isMultiUnit: locs.length > 1,
      dominantLevel: dominant,
    };
  });
}
