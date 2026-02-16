// Frame strip calculation utilities
// Used by filmstrip components to render multiple frames across proportional card widths

export const FRAME_THUMBNAIL_WIDTH = 96;  // 16:9 ratio at reasonable size
export const FRAME_THUMBNAIL_HEIGHT = 54;
export const DEFAULT_FRAME_INTERVAL = 3;  // Tag timeline frames at 3s intervals

export interface FrameSlot {
  index: number;          // Position in the strip (0, 1, 2...)
  timestamp: number;      // Calculated timestamp for this slot
  frameUrl: string;       // URL to the frame image
}

export interface FrameStripConfig {
  digestId: number;
  startTime: number;
  endTime: number;
  cardWidth: number;
  frameInterval?: number;  // Default 3s (tag timeline interval)
  authToken?: string | null;
}

/**
 * Build a frame URL for a specific frame index.
 * Centralizes URL construction to ensure consistency.
 */
export function buildFrameUrl(
  digestId: number,
  frameIndex: number,
  authToken?: string | null
): string {
  const paddedIndex = String(frameIndex).padStart(4, '0');
  let url = `/api/digest-frames/${digestId}/frame_${paddedIndex}.jpg`;
  if (authToken) {
    url += `?token=${authToken}`;
  }
  return url;
}

/**
 * Add auth token to any URL (for img tags that need authentication)
 */
export function addTokenToUrl(url: string, authToken?: string | null): string {
  if (!authToken || !url) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}token=${authToken}`;
}

/**
 * Calculate how many frame slots fit in the given card width
 */
export function calculateFrameSlotCount(cardWidth: number): number {
  return Math.max(1, Math.floor(cardWidth / FRAME_THUMBNAIL_WIDTH));
}

/**
 * Generate frame URLs for a clip/segment based on its duration and card width.
 * Uses the tag timeline frame interval (3s) to pick evenly distributed frames.
 */
export function generateFrameSlots(config: FrameStripConfig): FrameSlot[] {
  const { digestId, startTime, endTime, cardWidth, frameInterval = DEFAULT_FRAME_INTERVAL, authToken } = config;
  const duration = endTime - startTime;
  const slotCount = calculateFrameSlotCount(cardWidth);

  const slots: FrameSlot[] = [];

  for (let i = 0; i < slotCount; i++) {
    // Distribute slots evenly across the clip duration
    const slotTimestamp = slotCount === 1
      ? startTime + duration / 2  // Single slot: middle of clip
      : startTime + (duration * i) / (slotCount - 1);  // Multiple: evenly spaced

    // Calculate frame index based on tag timeline interval (3s)
    // Frame indices are 1-based
    const frameIndex = Math.floor(slotTimestamp / frameInterval) + 1;
    const frameUrl = buildFrameUrl(digestId, frameIndex, authToken);

    slots.push({
      index: i,
      timestamp: slotTimestamp,
      frameUrl,
    });
  }

  return slots;
}

/**
 * Calculate frame URL for a specific timestamp
 */
export function getFrameUrlForTimestamp(
  digestId: number,
  timestamp: number,
  frameInterval: number = DEFAULT_FRAME_INTERVAL,
  authToken?: string | null
): string {
  const frameIndex = Math.floor(timestamp / frameInterval) + 1;
  return buildFrameUrl(digestId, frameIndex, authToken);
}
