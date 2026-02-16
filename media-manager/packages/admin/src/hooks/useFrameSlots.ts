import { useMemo } from 'react';
import { generateFrameSlots, type FrameSlot } from '../utils/frameStripCalculator';
import { useDigestOptional } from '../contexts/DigestContext';

interface UseFrameSlotsConfig {
  startTime: number;
  endTime: number;
  cardWidth: number;
  // Optional overrides (useful when not in a DigestProvider)
  digestId?: number;
  authToken?: string | null;
}

/**
 * Hook to calculate frame slots for a clip/segment.
 * Automatically uses DigestContext if available, with optional overrides.
 *
 * @example
 * // Within a DigestProvider - uses context automatically
 * const frameSlots = useFrameSlots({
 *   startTime: clip.startTime,
 *   endTime: clip.endTime,
 *   cardWidth: 300,
 * });
 *
 * @example
 * // Without DigestProvider - provide values directly
 * const frameSlots = useFrameSlots({
 *   startTime: clip.startTime,
 *   endTime: clip.endTime,
 *   cardWidth: 300,
 *   digestId: 123,
 *   authToken: 'abc',
 * });
 */
export function useFrameSlots(config: UseFrameSlotsConfig): FrameSlot[] {
  const digestContext = useDigestOptional();

  // Use provided values or fall back to context
  const digestId = config.digestId ?? digestContext?.digestId;
  const authToken = config.authToken !== undefined ? config.authToken : digestContext?.authToken;

  return useMemo(() => {
    if (digestId === undefined) {
      console.warn('useFrameSlots: No digestId provided and not within DigestProvider');
      return [];
    }

    return generateFrameSlots({
      digestId,
      startTime: config.startTime,
      endTime: config.endTime,
      cardWidth: config.cardWidth,
      authToken: authToken ?? undefined,
    });
  }, [digestId, config.startTime, config.endTime, config.cardWidth, authToken]);
}
