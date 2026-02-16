/**
 * Utility for merging contiguous clips/segments that are within a gap threshold.
 * Used to combine clips that "build into each other" into single output clips.
 */

export const MERGE_GAP_THRESHOLD = 10; // seconds - max gap between clips to consider contiguous
export const MIN_MERGE_DURATION = 15; // seconds - minimum duration for a merged clip

/**
 * Position families for fuzzy matching.
 * Clips with positions in the same family can be merged together.
 */
const POSITION_FAMILIES: Record<string, string[]> = {
  oral: ['oral', 'blowjob', 'deepthroat', 'facefuck', 'fellatio', 'cunnilingus', 'rimming', 'bj', 'sucking'],
  cowgirl: ['cowgirl', 'reverse cowgirl', 'riding', 'girl on top', 'woman on top'],
  doggy: ['doggy style', 'doggy', 'prone bone', 'prone', 'from behind', 'rear entry', 'doggystyle'],
  missionary: ['missionary', 'mish', 'face to face'],
  standing: ['standing', 'against wall', 'lifted'],
  anal: ['anal', 'ass fuck', 'sodomy'],
  handjob: ['handjob', 'stroking', 'jerking'],
  titjob: ['titjob', 'titfuck', 'boobjob', 'paizuri'],
};

/**
 * Get the position family for a given position string.
 * Returns null if position is null/undefined, or the position itself if not in a known family.
 */
function getPositionFamily(position: string | null | undefined): string | null {
  if (!position) return null;
  const lower = position.toLowerCase();
  for (const [family, members] of Object.entries(POSITION_FAMILIES)) {
    if (members.some(m => lower.includes(m) || m.includes(lower))) {
      return family;
    }
  }
  // Not in a known family - treat position as its own family
  return position.toLowerCase();
}

/**
 * Check if two positions are similar enough to be merged.
 * Returns true if:
 * - BOTH positions are null/undefined (both untagged)
 * - BOTH positions are in the same family
 *
 * NOTE: If only ONE position is null, returns FALSE to prevent
 * random merges between tagged and untagged clips.
 */
function arePositionsSimilar(pos1: unknown, pos2: unknown): boolean {
  const family1 = getPositionFamily(pos1 as string | null | undefined);
  const family2 = getPositionFamily(pos2 as string | null | undefined);

  // Both null = both untagged, allow merge
  if (family1 === null && family2 === null) return true;

  // One null, one not = different categories, don't merge
  if (family1 === null || family2 === null) return false;

  return family1 === family2;
}

/**
 * Base requirements for items that can be merged (clips or vocal segments).
 * This is a minimal interface - actual types can have additional properties.
 */
export interface MergeableBase {
  id: number;
  startTime: number;
  endTime: number;
  duration: number;
  tags?: string[];
  keyframeUrl?: string | null;
  isIncluded?: number | boolean;
}

/**
 * Merged item properties that get added to the original type
 */
export interface MergedProperties {
  isMerged: boolean;
  mergedCount: number;
  originalIds: number[];
}

/**
 * Creates a merged item from an array of items to merge.
 * Returns the original item with merged properties added.
 */
function createMergedItem<T extends MergeableBase>(items: T[]): T & MergedProperties {
  if (items.length === 1) {
    return {
      ...items[0],
      isMerged: false,
      mergedCount: 1,
      originalIds: [items[0].id],
    };
  }

  // Merge multiple items
  const first = items[0];
  const last = items[items.length - 1];
  const originalIds = items.map(i => i.id);

  // Combine tags (union, deduplicated)
  const allTags = [...new Set(items.flatMap(i => i.tags || []))];

  // Use keyframe from middle clip for best representation
  const middleIdx = Math.floor(items.length / 2);
  const middleItem = items[middleIdx];

  // isIncluded: true only if ALL underlying clips are included
  const allIncluded = items.every(i =>
    i.isIncluded === 1 || i.isIncluded === true
  );

  return {
    ...first,  // Base properties from first item
    id: first.id,  // Use first clip's ID as representative
    startTime: first.startTime,
    endTime: last.endTime,
    duration: last.endTime - first.startTime,
    tags: allTags,
    keyframeUrl: middleItem.keyframeUrl,
    isIncluded: typeof first.isIncluded === 'boolean' ? allIncluded : (allIncluded ? 1 : 0),
    isMerged: true,
    mergedCount: items.length,
    originalIds,
  } as T & MergedProperties;
}

/**
 * Merges contiguous items that are within the gap threshold.
 *
 * @param items - Array of items to potentially merge
 * @param groupKey - Optional: only merge items within the same group (e.g., 'position', 'vocalCategory')
 * @param gapThreshold - Gap in seconds to consider items contiguous (default: MERGE_GAP_THRESHOLD)
 * @param minDuration - Minimum duration for merged clips (default: MIN_MERGE_DURATION)
 * @returns Array of merged items (original type with MergedProperties added)
 */
export function mergeContiguousItems<T extends MergeableBase>(
  items: T[],
  groupKey?: keyof T,
  gapThreshold: number = MERGE_GAP_THRESHOLD,
  minDuration: number = MIN_MERGE_DURATION
): (T & MergedProperties)[] {
  if (items.length === 0) return [];

  // Sort by startTime
  const sorted = [...items].sort((a, b) => a.startTime - b.startTime);

  const result: (T & MergedProperties)[] = [];
  let currentMerge: T[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = currentMerge[currentMerge.length - 1];
    const curr = sorted[i];

    // Check if should merge: within gap threshold AND same group
    // Negative gaps (overlaps) are allowed - they should merge
    const gap = curr.startTime - prev.endTime;
    const withinGap = gap <= gapThreshold;
    // Use fuzzy matching for position-like keys, exact match for others
    const sameGroup = !groupKey || (
      groupKey === 'position' || groupKey === 'dominantPosition'
        ? arePositionsSimilar(prev[groupKey], curr[groupKey])
        : prev[groupKey] === curr[groupKey]
    );

    if (withinGap && sameGroup) {
      currentMerge.push(curr);
    } else {
      // Finalize current merge and start new one
      result.push(createMergedItem(currentMerge));
      currentMerge = [curr];
    }
  }

  // Don't forget the last merge group
  result.push(createMergedItem(currentMerge));

  // Second pass: filter out clips that are too short (don't force merge - that creates cuts)
  return result.filter(clip => clip.duration >= minDuration);
}

/**
 * Calculate duration of a group of items.
 */
function getGroupDuration<T extends MergeableBase>(group: T[]): number {
  if (group.length === 0) return 0;
  const first = group[0];
  const last = group[group.length - 1];
  return last.endTime - first.startTime;
}

/**
 * Type guard to check if an item has merged properties
 */
export function isMergedItem<T extends MergeableBase>(
  item: T | (T & MergedProperties)
): item is T & MergedProperties {
  return 'isMerged' in item && 'originalIds' in item;
}

/**
 * Properties added to items to indicate their merge group membership.
 * Unlike MergedProperties, this does NOT collapse items - it just marks them.
 */
export interface WithMergeGroup {
  mergeGroupId: string;      // Unique identifier for the merge group
  mergeGroupSize: number;    // Total items in this group (1 = no merge)
  mergeGroupIndex: number;   // Position within the group (0-indexed)
  isFirstInGroup: boolean;   // True if first item in group
  isLastInGroup: boolean;    // True if last item in group
}

/**
 * Identifies merge groups without collapsing items.
 * Returns all original items with merge group metadata attached.
 *
 * This is useful for displaying individual items while showing
 * which ones will be merged during generation.
 *
 * @param items - Array of items to analyze
 * @param groupKey - Optional: only group items within the same category (e.g., 'position')
 * @param gapThreshold - Gap in seconds to consider items contiguous (default: MERGE_GAP_THRESHOLD)
 * @param minDuration - Minimum duration for merged clips (default: MIN_MERGE_DURATION)
 * @returns Array of original items with WithMergeGroup properties added
 */
export function identifyMergeGroups<T extends MergeableBase>(
  items: T[],
  groupKey?: keyof T,
  gapThreshold: number = MERGE_GAP_THRESHOLD,
  minDuration: number = MIN_MERGE_DURATION
): (T & WithMergeGroup)[] {
  if (items.length === 0) return [];

  // Sort by startTime
  const sorted = [...items].sort((a, b) => a.startTime - b.startTime);

  // First pass: identify groups (same logic as mergeContiguousItems)
  let groups: T[][] = [];
  let currentGroup: T[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = currentGroup[currentGroup.length - 1];
    const curr = sorted[i];

    // Check if should merge: within gap threshold AND same group
    // Negative gaps (overlaps) are allowed - they should merge
    const gap = curr.startTime - prev.endTime;
    const withinGap = gap <= gapThreshold;
    // Use fuzzy matching for position-like keys, exact match for others
    const sameGroup = !groupKey || (
      groupKey === 'position' || groupKey === 'dominantPosition'
        ? arePositionsSimilar(prev[groupKey], curr[groupKey])
        : prev[groupKey] === curr[groupKey]
    );

    if (withinGap && sameGroup) {
      currentGroup.push(curr);
    } else {
      groups.push(currentGroup);
      currentGroup = [curr];
    }
  }
  groups.push(currentGroup);

  // Second pass: filter out groups that are too short (don't force merge - that creates cuts)
  groups = groups.filter(group => getGroupDuration(group) >= minDuration);

  // Third pass: assign merge group metadata to each item
  const result: (T & WithMergeGroup)[] = [];

  for (const group of groups) {
    const groupId = `group-${group[0].id}`;
    const groupSize = group.length;

    for (let i = 0; i < group.length; i++) {
      result.push({
        ...group[i],
        mergeGroupId: groupId,
        mergeGroupSize: groupSize,
        mergeGroupIndex: i,
        isFirstInGroup: i === 0,
        isLastInGroup: i === group.length - 1,
      });
    }
  }

  return result;
}
