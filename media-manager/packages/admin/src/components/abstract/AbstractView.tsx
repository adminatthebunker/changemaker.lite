import { useState, useEffect, useCallback, useMemo } from 'react';
import AbstractSourceFilmstrip from './AbstractSourceFilmstrip';
import AbstractSequenceFilmstrip from './AbstractSequenceFilmstrip';
import AbstractSegmentFilmstrip from './AbstractSegmentFilmstrip';
import AbstractTagFilterBar from './AbstractTagFilterBar';
import AbstractTranscriptPanel, { TranscriptSegment } from './AbstractTranscriptPanel';
import AbstractOptionsPanel, { AbstractOptions } from './AbstractOptionsPanel';
import AbstractTimeline from './AbstractTimeline';
import { useAbstractFilters, type PotentialClip } from './hooks/useAbstractFilters';
import { mergeContiguousItems } from '../../utils/mergeContiguousItems';

export interface Digest {
  id: number;
  videoId: number;
  status: string;
  transcript?: TranscriptSegment[] | null;
  frameCount?: number;
  completedAt?: string | null;
  createdAt: string;
}

export interface Video {
  id: number;
  filename: string;
  path: string;
  duration?: number;
  durationSeconds?: number;
}

// Segment type from V2 pipeline (videoSegments table)
export type SegmentType = 'scene' | 'tag_change' | 'vocal' | 'fixed_interval';
export type VocalCategory = 'dialogue' | 'dirty_talk' | 'climax' | 'interview' | 'moan';
export type SegmentTabType = 'scenes' | 'transitions' | 'vocals' | 'all';

export interface Segment {
  id: number;
  digestId: number;
  videoId: number;
  segmentType: SegmentType;
  startTime: number;
  endTime: number;
  duration: number;
  tags: string[];
  transcriptSnippet?: string | null;
  vocalCategory?: VocalCategory | null;
  positionChange?: string | null;
  dominantPosition?: string | null;
  interestScore: number;
  hasEyeContact: boolean;
  hasFullSentence: boolean;
  isClimaxMoment: boolean;
  keyframePath?: string | null;
  keyframeTimestamp?: number | null;
  keyframeUrl?: string | null;
  // Sequence fields
  isIncluded: boolean;
  sequenceOrder?: number | null;
  isHook: boolean;
  hookSourceClipId?: number | null; // If set, this is a hook copy (virtual segment for display)
}

// Legacy SelectedClip type for backward compatibility during transition
interface SelectedClip {
  id: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  isIncluded: number;
  isHook: number; // 1 = this clip is the cinematic hook (teaser at start)
  sequenceOrder: number;
  hookSourceClipId?: number | null; // If set, this is a hook copy cloned from the referenced clip
  reason?: string | null;
  interestScore?: number | null;
  position?: string | null;
  transcriptHint?: string | null;
  tags?: string[] | null;
  source: 'machine' | 'manual';
}

// Helper to convert segment to SelectedClip format for existing components
function segmentToSelectedClip(segment: Segment): SelectedClip {
  // Map segment type to clip type
  const clipTypeMap: Record<SegmentType, SelectedClip['clipType']> = {
    scene: 'action',
    tag_change: 'action',
    vocal: segment.isClimaxMoment ? 'climax' : 'highlight',
    fixed_interval: 'action',
  };

  return {
    id: segment.id,
    clipType: segment.isHook ? 'hook' : clipTypeMap[segment.segmentType],
    startTime: segment.startTime,
    endTime: segment.endTime,
    duration: segment.duration,
    isIncluded: segment.isIncluded ? 1 : 0,
    isHook: segment.isHook ? 1 : 0,
    sequenceOrder: segment.sequenceOrder ?? 0,
    hookSourceClipId: segment.hookSourceClipId ?? null,
    reason: segment.positionChange || segment.transcriptSnippet || null,
    interestScore: segment.interestScore,
    position: segment.dominantPosition || null,
    transcriptHint: segment.transcriptSnippet || null,
    tags: segment.tags,
    source: 'machine',
  };
}

interface AbstractViewProps {
  digest: Digest;
  video: Video;
  authHeaders: Record<string, string>;
  onGenerate: () => void;
  generating: boolean;
}

export function AbstractView({
  digest,
  video,
  authHeaders,
  onGenerate,
  generating,
}: AbstractViewProps) {
  // Core state - V2 segment-based
  const [segments, setSegments] = useState<Segment[]>([]); // All segments for source filmstrip
  const [sequenceSegments, setSequenceSegments] = useState<Segment[]>([]); // Segments in sequence
  const [clips, setClips] = useState<SelectedClip[]>([]); // Converted for compatibility
  const [potentialClips, setPotentialClips] = useState<PotentialClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UI state
  const [selectedFrameIndex, setSelectedFrameIndex] = useState<number | null>(null);
  const [editedSegments, setEditedSegments] = useState<Map<number, string>>(new Map());
  const [currentTime, setCurrentTime] = useState<number | undefined>(undefined);
  const [adFramePreviewUrl, setAdFramePreviewUrl] = useState<string | undefined>(undefined);
  const [showTimeline, setShowTimeline] = useState(true);
  const [activeTab, setActiveTab] = useState<SegmentTabType>('all');
  const [buildingSequence, setBuildingSequence] = useState(false);
  const [lastAutoSequenceResult, setLastAutoSequenceResult] = useState<{
    clipCount: number;
    positionCoverage: Record<string, number>;
    totalDuration: number;
  } | null>(null);

  // Master/slave sync state - whichever layer user last touched is master
  type MasterLayer = 'source' | 'sequence' | 'segments' | 'timeline' | null;
  const [activeFrameUrl, setActiveFrameUrl] = useState<string | null>(null);
  const [activeTimestamp, setActiveTimestamp] = useState<number | null>(null);
  const [activeClipInSequence, setActiveClipInSequence] = useState(false);
  const [masterLayer, setMasterLayer] = useState<MasterLayer>(null);

  // Options state
  const [options, setOptions] = useState<AbstractOptions>({
    burnCaptions: false,
    captionStyle: { position: 'bottom', fontSize: 'medium' },
    closingAdImagePath: null,
    closingAdDuration: 5,
    name: '',
  });

  const transcript = (digest.transcript || []) as TranscriptSegment[];

  // Extract token from authHeaders for use in image URLs
  const authToken = useMemo(() => {
    const authHeader = authHeaders['Authorization'] || authHeaders['authorization'];
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }
    return null;
  }, [authHeaders]);

  // Helper to append auth token to frame URLs for img tags
  const addTokenToUrl = useCallback((url: string): string => {
    if (!authToken || !url) return url;
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}token=${authToken}`;
  }, [authToken]);

  // Use filter hook
  const {
    filters,
    setMinScore,
    toggleType,
    toggleTag,
    clearFilters,
    filteredClips: filteredPotentialClips,
    availableTypes,
    availableTags,
    totalClips: totalPotentialClips,
    filteredCount,
    selectedCount: potentialSelectedCount,
  } = useAbstractFilters({
    potentialClips,
  });

  // Calculate video duration with fallback to clips data
  const videoDuration = useMemo(() => {
    const fromVideo = video.duration || video.durationSeconds;
    if (fromVideo && fromVideo > 0) return fromVideo;

    // Fallback: use max endTime from clips
    if (clips.length > 0) {
      return Math.max(...clips.map(c => c.endTime));
    }

    // Last resort: potential clips timestamp + buffer
    if (potentialClips.length > 0) {
      return Math.max(...potentialClips.map(c => c.timestamp + 30));
    }

    return 0;
  }, [video.duration, video.durationSeconds, clips, potentialClips]);

  // Filter segments by active tab
  const filteredSegments = useMemo(() => {
    switch (activeTab) {
      case 'scenes':
        return segments.filter((s) => s.segmentType === 'scene');
      case 'transitions':
        return segments.filter((s) => s.segmentType === 'tag_change');
      case 'vocals':
        return segments.filter((s) => s.segmentType === 'vocal');
      case 'all':
      default:
        return segments;
    }
  }, [segments, activeTab]);

  // Get segment counts for tabs
  const segmentCounts = useMemo(() => ({
    scenes: segments.filter((s) => s.segmentType === 'scene').length,
    transitions: segments.filter((s) => s.segmentType === 'tag_change').length,
    vocals: segments.filter((s) => s.segmentType === 'vocal').length,
    all: segments.length,
  }), [segments]);

  // Get thumbnail URL for a clip (uses segment keyframeUrl or falls back to potential clips)
  const getClipThumbnailUrl = useCallback((clip: { id?: number; startTime: number; duration: number }): string | undefined => {
    // First try to find matching segment with keyframeUrl
    if (clip.id) {
      const segment = sequenceSegments.find((s) => s.id === clip.id);
      if (segment?.keyframeUrl) return segment.keyframeUrl;
    }

    // Fall back to potential clips
    if (potentialClips.length === 0) return undefined;
    const midTime = clip.startTime + clip.duration / 2;
    const closestPotential = potentialClips.reduce((prev, curr) =>
      Math.abs(curr.timestamp - midTime) < Math.abs(prev.timestamp - midTime) ? curr : prev,
      potentialClips[0]
    );
    return closestPotential?.frameUrl;
  }, [sequenceSegments, potentialClips]);

  // Load sequence segments (segments that are included in the sequence)
  const loadSequenceSegments = useCallback(async () => {
    try {
      const res = await fetch(`/api/digests/${digest.id}/sequence-segments`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        const segs = (data.segments || []).map((seg: Segment) => ({
          ...seg,
          keyframeUrl: seg.keyframeUrl ? addTokenToUrl(seg.keyframeUrl) : null,
        }));
        setSequenceSegments(segs);
        // Convert to SelectedClip format for compatibility with existing components
        setClips(segs.map(segmentToSelectedClip));
      }
    } catch (err) {
      console.error('Failed to load sequence segments:', err);
    }
  }, [digest.id, authHeaders, addTokenToUrl]);

  // Load all segments (for source filmstrip tabs)
  const loadAllSegments = useCallback(async () => {
    try {
      const res = await fetch(`/api/digests/${digest.id}/segments`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        const segs = (data.segments || []).map((seg: Segment) => ({
          ...seg,
          keyframeUrl: seg.keyframePath
            ? addTokenToUrl(`/api/digest-frames/${digest.id}/${seg.keyframePath.split('/').pop()}`)
            : null,
        }));
        setSegments(segs);
      }
    } catch (err) {
      console.error('Failed to load all segments:', err);
    }
  }, [digest.id, authHeaders, addTokenToUrl]);

  // Load potential clips (legacy endpoint for now)
  const loadPotentialClips = useCallback(async () => {
    try {
      const res = await fetch(`/api/digests/${digest.id}/potential-clips?minScore=3`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        // Add auth token to frame URLs for img tags
        const clipsWithTokenUrls = (data.potentialClips || []).map((clip: PotentialClip) => ({
          ...clip,
          frameUrl: addTokenToUrl(clip.frameUrl),
        }));
        setPotentialClips(clipsWithTokenUrls);
      }
    } catch (err) {
      console.error('Failed to load potential clips:', err);
    }
  }, [digest.id, authHeaders, addTokenToUrl]);

  // Handle add segment to sequence
  const handleAddSegmentToSequence = useCallback(async (segmentId: number) => {
    try {
      const res = await fetch(`/api/digests/${digest.id}/segments/${segmentId}/include`, {
        method: 'POST',
        headers: authHeaders,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to add segment');
      }

      // Reload sequence
      await loadSequenceSegments();
      await loadAllSegments();
    } catch (err) {
      console.error('Failed to add segment:', err);
      alert(err instanceof Error ? err.message : 'Failed to add segment');
    }
  }, [digest.id, authHeaders, loadSequenceSegments, loadAllSegments]);

  // Handle add clip from frame (legacy - finds closest segment)
  const handleAddClipFromFrame = useCallback(async (frameIndex: number) => {
    // Find the segment closest to the frame's timestamp
    const potentialClip = potentialClips.find((pc) => pc.frameIndex === frameIndex);
    if (!potentialClip) return;

    if (segments.length === 0) {
      alert('No segments available. Please run segment analysis first.');
      return;
    }

    const timestamp = potentialClip.timestamp;
    const closestSegment = segments.reduce((prev, curr) =>
      Math.abs(curr.startTime - timestamp) < Math.abs(prev.startTime - timestamp) ? curr : prev
    );

    if (closestSegment && closestSegment.id != null) {
      await handleAddSegmentToSequence(closestSegment.id);
    } else {
      alert('Could not find a valid segment to add.');
    }
  }, [potentialClips, segments, handleAddSegmentToSequence]);

  // Handle toggle include/exclude (segment-based)
  const handleToggleInclude = useCallback(async (segmentId: number) => {
    const segment = sequenceSegments.find((s) => s.id === segmentId);
    if (!segment) return;

    // Optimistic update
    setClips((prev) =>
      prev.map((c) => (c.id === segmentId ? { ...c, isIncluded: c.isIncluded === 1 ? 0 : 1 } : c))
    );

    try {
      const res = await fetch(`/api/digests/${digest.id}/segments/${segmentId}/toggle`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (!res.ok) throw new Error('Failed to toggle segment');

      // Reload to get updated state
      await loadSequenceSegments();
      await loadAllSegments();
    } catch (err) {
      console.error('Failed to toggle segment inclusion:', err);
      loadSequenceSegments();
    }
  }, [sequenceSegments, digest.id, authHeaders, loadSequenceSegments, loadAllSegments]);

  // Handle remove segment from sequence
  const handleDeleteClip = useCallback(async (segmentId: number) => {
    // Optimistic update
    setClips((prev) => prev.filter((c) => c.id !== segmentId));
    setSequenceSegments((prev) => prev.filter((s) => s.id !== segmentId));

    try {
      const res = await fetch(`/api/digests/${digest.id}/segments/${segmentId}/exclude`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (!res.ok) throw new Error('Failed to remove segment');

      await loadAllSegments();
    } catch (err) {
      console.error('Failed to remove segment:', err);
      loadSequenceSegments();
      loadAllSegments();
    }
  }, [digest.id, authHeaders, loadSequenceSegments, loadAllSegments]);

  // Handle set as hook (segment-based)
  const handleSetAsHook = useCallback(async (segmentId: number, isHook: boolean) => {
    if (!isHook) {
      // Cannot unset hook via this method - just toggle off
      await handleToggleInclude(segmentId);
      return;
    }

    try {
      const res = await fetch(`/api/digests/${digest.id}/segments/${segmentId}/set-hook`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to set hook');
      }
      // Reload to get updated sequence
      await loadSequenceSegments();
      await loadAllSegments();
    } catch (err) {
      console.error('Failed to set segment as hook:', err);
      alert(err instanceof Error ? err.message : 'Failed to set hook');
      loadSequenceSegments();
    }
  }, [digest.id, authHeaders, loadSequenceSegments, loadAllSegments, handleToggleInclude]);

  // Initial data load
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);

      try {
        await Promise.all([
          loadSequenceSegments(),
          loadAllSegments(),
          loadPotentialClips(),
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [loadSequenceSegments, loadAllSegments, loadPotentialClips]);

  // Edit transcript segment
  const handleEditSegment = useCallback((index: number, text: string) => {
    setEditedSegments((prev) => {
      const next = new Map(prev);
      next.set(index, text);
      return next;
    });
  }, []);

  // Master/slave handlers - set master when user starts interacting with a layer
  const handleSourcePointerDown = useCallback(() => {
    console.log('[SYNC] Master changed: source');
    setMasterLayer('source');
  }, []);

  const handleSequencePointerDown = useCallback(() => {
    console.log('[SYNC] Master changed: sequence');
    setMasterLayer('sequence');
  }, []);

  const handleTimelinePointerDown = useCallback(() => {
    console.log('[SYNC] Master changed: timeline');
    setMasterLayer('timeline');
  }, []);

  const handleSegmentsPointerDown = useCallback(() => {
    console.log('[SYNC] Master changed: segments');
    setMasterLayer('segments');
  }, []);

  // Handle active segment change from segment filmstrip (only called when segments is master)
  const handleSegmentsActiveSegmentChange = useCallback((frameUrl: string, timestamp: number, isInSequence: boolean) => {
    console.log('[SYNC] Segments emits:', { frameUrl: frameUrl.split('/').pop(), timestamp: timestamp.toFixed(1), isInSequence });
    setActiveFrameUrl(frameUrl);
    setActiveTimestamp(timestamp);
    setActiveClipInSequence(isInSequence);
    setCurrentTime(timestamp);
  }, []);

  // Handle active clip change from source filmstrip (only called when source is master)
  const handleSourceActiveClipChange = useCallback((frameUrl: string, timestamp: number, isInSequence: boolean) => {
    console.log('[SYNC] Source emits:', { frameUrl: frameUrl.split('/').pop(), timestamp: timestamp.toFixed(1), isInSequence });
    setActiveFrameUrl(frameUrl);
    setActiveTimestamp(timestamp);
    setActiveClipInSequence(isInSequence);
    setCurrentTime(timestamp);
  }, []);

  // Handle active clip change from sequence filmstrip (only called when sequence is master)
  const handleSequenceActiveClipChange = useCallback((frameUrl: string, timestamp: number) => {
    console.log('[SYNC] Sequence emits:', { frameUrl: frameUrl.split('/').pop(), timestamp: timestamp.toFixed(1) });
    setActiveFrameUrl(frameUrl);
    setActiveTimestamp(timestamp);
    setActiveClipInSequence(true); // Always true for sequence clips
    setCurrentTime(timestamp);
  }, []);

  // Handle timeline clip click - sets timeline as master and syncs both filmstrips by frameUrl
  const handleTimelineClipClick = useCallback((clip: { startTime: number; frameUrl?: string }) => {
    console.log('[SYNC] Timeline clip clicked:', { frameUrl: clip.frameUrl?.split('/').pop(), startTime: clip.startTime });
    setMasterLayer('timeline');
    if (clip.frameUrl) setActiveFrameUrl(clip.frameUrl);
    setActiveTimestamp(clip.startTime);
    setActiveClipInSequence(true); // Clicked clip is in sequence
    setCurrentTime(clip.startTime);
  }, []);

  // Jump to time (from transcript click)
  const handleJumpToTime = useCallback((timestamp: number) => {
    setCurrentTime(timestamp);
    setActiveTimestamp(timestamp);

    // Find potential clip closest to timestamp and select it
    if (filteredPotentialClips.length > 0) {
      const closestClip = filteredPotentialClips.reduce((prev, curr) =>
        Math.abs(curr.timestamp - timestamp) < Math.abs(prev.timestamp - timestamp) ? curr : prev,
        filteredPotentialClips[0]
      );
      const index = filteredPotentialClips.indexOf(closestClip);
      if (index >= 0) {
        setSelectedFrameIndex(index);
      }
    }
  }, [filteredPotentialClips]);

  // Upload ad frame
  const handleUploadAdFrame = useCallback(async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(`/api/digests/${digest.id}/upload-ad-frame`, {
      method: 'POST',
      headers: authHeaders,
      body: formData,
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Upload failed');
    }

    const data = await res.json();
    setAdFramePreviewUrl(data.previewUrl);
    return data;
  }, [digest.id, authHeaders]);

  // Handle build smart sequence (one clip per position phase)
  const handleBuildSmartSequence = useCallback(async () => {
    setBuildingSequence(true);
    try {
      const res = await fetch(`/api/digests/${digest.id}/auto-sequence`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Use default one-per-phase mode
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to build sequence');
      }

      const data = await res.json();
      setLastAutoSequenceResult({
        clipCount: data.clipCount,
        positionCoverage: data.positionCoverage,
        totalDuration: data.totalDuration,
      });

      // Reload sequence and segments
      await loadSequenceSegments();
      await loadAllSegments();
    } catch (err) {
      console.error('Failed to build smart sequence:', err);
      alert(err instanceof Error ? err.message : 'Failed to build sequence');
    } finally {
      setBuildingSequence(false);
    }
  }, [digest.id, authHeaders, loadSequenceSegments, loadAllSegments]);

  // Handle generate
  const handleGenerate = useCallback(async () => {
    const includedClips = clips.filter((c) => c.isIncluded === 1);
    if (includedClips.length === 0) {
      alert('No clips selected for generation');
      return;
    }

    const editedTranscript = Array.from(editedSegments.entries()).map(([index, text]) => ({
      index,
      text,
    }));

    try {
      const res = await fetch(`/api/digests/${digest.id}/generate`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          burnCaptions: options.burnCaptions,
          captionStyle: options.captionStyle,
          editedTranscript: editedTranscript.length > 0 ? editedTranscript : undefined,
          closingAdImagePath: options.closingAdImagePath,
          closingAdDuration: options.closingAdDuration,
          name: options.name || undefined,
          sequenceOnly: true,  // Only generate compilation, use Clip panel for individual clips
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to start generation');
        return;
      }

      onGenerate();
    } catch (err) {
      console.error('Failed to start generation:', err);
      alert('Failed to start generation');
    }
  }, [digest.id, clips, options, editedSegments, authHeaders, onGenerate]);

  // Handle frame click in source filmstrip
  const handleFrameClick = useCallback((clip: PotentialClip) => {
    setCurrentTime(clip.timestamp);
  }, []);

  // Calculate stats
  const includedClips = clips.filter((c) => c.isIncluded === 1);
  const includedClipsCount = includedClips.length;

  // Diversity metrics
  const diversityMetrics = useMemo(() => {
    const positions = new Set(includedClips.map((c) => c.position).filter(Boolean));
    const tags = new Set(includedClips.flatMap((c) => c.tags || []));
    const avgScore = includedClips.length > 0
      ? includedClips.reduce((sum, c) => sum + (c.interestScore || 0), 0) / includedClips.length
      : 0;

    return {
      positionCount: positions.size,
      tagCount: tags.size,
      averageScore: avgScore,
    };
  }, [includedClips]);

  // Calculate merged clip stats to preview actual output (matching backend merge logic)
  const mergedClipStats = useMemo(() => {
    if (includedClips.length === 0) {
      return { mergedCount: 0, originalCount: 0, mergedDuration: 0, originalDuration: 0 };
    }

    const hookClips = includedClips.filter(c => c.isHook === 1);
    const regularClips = includedClips.filter(c => c.isHook !== 1);

    const hookDuration = hookClips.reduce((sum, c) => sum + c.duration, 0);
    const originalDuration = includedClips.reduce((sum, c) => sum + c.duration, 0);

    if (regularClips.length === 0) {
      return {
        mergedCount: hookClips.length,
        originalCount: includedClips.length,
        mergedDuration: hookDuration,
        originalDuration,
      };
    }

    // Map to mergeable format with endTime
    const mergeableClips = regularClips.map(c => ({
      id: c.id,
      startTime: c.startTime,
      endTime: c.startTime + c.duration,
      duration: c.duration,
      position: c.position,
    }));

    // Merge using same logic as backend (position-based grouping)
    const merged = mergeContiguousItems(mergeableClips, 'position');

    // Calculate merged duration
    const mergedDuration = hookDuration + merged.reduce((sum, c) => sum + c.duration, 0);

    return {
      mergedCount: hookClips.length + merged.length,
      originalCount: includedClips.length,
      mergedDuration,
      originalDuration,
    };
  }, [includedClips]);

  // Insertion point data - calculate where a potential clip would insert in sequence
  const insertionPointData = useMemo(() => {
    console.log('[SYNC] Calculating insertion point:', {
      activeTimestamp,
      activeClipInSequence,
      clipsCount: clips.length,
    });

    if (activeTimestamp === null || activeClipInSequence) {
      console.log('[SYNC] Insertion point: null (timestamp null or clip in sequence)');
      return null;
    }

    const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
    const insertIndex = sortedClips.findIndex((c) => c.startTime > activeTimestamp);
    const sequencePosition = insertIndex === -1 ? sortedClips.length : insertIndex;
    const timelinePercentage = videoDuration > 0 ? (activeTimestamp / videoDuration) * 100 : 0;

    const result = {
      timestamp: activeTimestamp,
      sequenceInsertIndex: sequencePosition,
      timelinePercentage,
    };
    console.log('[SYNC] Insertion point calculated:', result);
    return result;
  }, [activeTimestamp, activeClipInSequence, clips, videoDuration]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500 rounded-lg p-4 text-red-400">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Compact Header + Options Bar */}
      <div className="bg-gray-800 rounded-lg p-2">
        {/* Mobile: stacked layout */}
        <div className="flex flex-col gap-2 md:hidden">
          {/* Row 1: Title + stats */}
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-medium text-white truncate flex-1">{video.filename}</h3>
            <span className="text-xs text-gray-400 whitespace-nowrap">
              {mergedClipStats.mergedCount} clips
              {mergedClipStats.mergedDuration > 0 && ` · ${Math.floor(mergedClipStats.mergedDuration / 60)}m ${Math.round(mergedClipStats.mergedDuration % 60)}s`}
            </span>
          </div>
          {/* Row 2: Options */}
          <AbstractOptionsPanel
            options={options}
            onOptionsChange={setOptions}
            onUploadAdFrame={handleUploadAdFrame}
            adFramePreviewUrl={adFramePreviewUrl}
            compact
          />
          {/* Row 3: Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleBuildSmartSequence}
              disabled={buildingSequence || segments.length === 0}
              className="flex-1 px-3 py-2 bg-purple-600 text-white text-sm rounded hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
              title="Auto-select one clip per position phase for a condensed preview"
            >
              {buildingSequence ? (
                <>
                  <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Building...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  Smart Sequence
                </>
              )}
            </button>
            {lastAutoSequenceResult && (
              <span className="text-[10px] text-purple-400 whitespace-nowrap">
                {Object.keys(lastAutoSequenceResult.positionCoverage).length} pos
              </span>
            )}
            <button
              onClick={handleGenerate}
              disabled={generating || includedClipsCount === 0}
              className="flex-1 px-3 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {generating ? (
                <>
                  <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  Generate
                </>
              )}
            </button>
          </div>
        </div>
        {/* Desktop: single row (unchanged) */}
        <div className="hidden md:flex items-center justify-between gap-4">
          {/* Title and stats */}
          <div className="flex items-center gap-3 min-w-0">
            <h3 className="text-sm font-medium text-white truncate max-w-[300px]">{video.filename}</h3>
            <span className="text-xs text-gray-400 whitespace-nowrap">
              {mergedClipStats.originalCount} selected → {mergedClipStats.mergedCount} output
              {mergedClipStats.originalCount > mergedClipStats.mergedCount && (
                <span className="text-purple-400 ml-1">
                  ({mergedClipStats.originalCount - mergedClipStats.mergedCount} merged)
                </span>
              )}
              {mergedClipStats.mergedDuration > 0 && ` · ${Math.floor(mergedClipStats.mergedDuration / 60)}m ${Math.round(mergedClipStats.mergedDuration % 60)}s`}
            </span>
          </div>

          {/* Options Panel (inline) */}
          <div className="flex-1">
            <AbstractOptionsPanel
              options={options}
              onOptionsChange={setOptions}
              onUploadAdFrame={handleUploadAdFrame}
              adFramePreviewUrl={adFramePreviewUrl}
              compact
            />
          </div>

          {/* Build Smart Sequence Button */}
          <button
            onClick={handleBuildSmartSequence}
            disabled={buildingSequence || segments.length === 0}
            className="px-3 py-1.5 bg-purple-600 text-white text-sm rounded hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center gap-1.5 flex-shrink-0"
            title="Auto-select one clip per position phase for a condensed preview"
          >
            {buildingSequence ? (
              <>
                <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Building...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Smart Sequence
              </>
            )}
          </button>

          {/* Position diversity info */}
          {lastAutoSequenceResult && (
            <span className="text-[10px] text-purple-400 whitespace-nowrap">
              {Object.keys(lastAutoSequenceResult.positionCoverage).length} positions
            </span>
          )}

          {/* Generate Button */}
          <button
            onClick={handleGenerate}
            disabled={generating || includedClipsCount === 0}
            className="px-3 py-1.5 bg-green-600 text-white text-sm rounded hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center gap-1.5 flex-shrink-0"
          >
            {generating ? (
              <>
                <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                Generate Sequence
              </>
            )}
          </button>
        </div>
      </div>

      {/* Segment Type Tabs */}
      <div className="bg-gray-800 rounded-lg p-2">
        <div className="flex items-center gap-1">
          {([
            { key: 'scenes' as const, label: 'Scenes', color: 'blue' },
            { key: 'transitions' as const, label: 'Transitions', color: 'orange' },
            { key: 'vocals' as const, label: 'Vocals', color: 'purple' },
            { key: 'all' as const, label: 'All', color: 'gray' },
          ]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 text-xs rounded-md transition-colors flex items-center gap-1.5 ${
                activeTab === tab.key
                  ? tab.color === 'blue' ? 'bg-blue-600 text-white' :
                    tab.color === 'orange' ? 'bg-orange-600 text-white' :
                    tab.color === 'purple' ? 'bg-purple-600 text-white' :
                    'bg-gray-600 text-white'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
            >
              {tab.label}
              <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                activeTab === tab.key ? 'bg-white/20' : 'bg-gray-600'
              }`}>
                {segmentCounts[tab.key]}
              </span>
            </button>
          ))}
          <div className="flex-1" />
          <span className="text-xs text-gray-400">
            {filteredSegments.filter(s => s.isIncluded).length} in sequence
          </span>
        </div>
      </div>

      {/* Filter bar (for potential clips view) */}
      <AbstractTagFilterBar
        availableTypes={availableTypes}
        selectedTypes={filters.selectedTypes}
        onToggleType={toggleType}
        availableTags={availableTags}
        selectedTags={filters.selectedTags}
        onToggleTag={toggleTag}
        minScore={filters.minScore}
        onMinScoreChange={setMinScore}
        onClearFilters={clearFilters}
        totalClips={totalPotentialClips}
        filteredCount={filteredCount}
        selectedCount={potentialSelectedCount}
        diversityMetrics={diversityMetrics}
      />

      {/* Potential clips filmstrip - sorted chronologically by timestamp */}
      {potentialClips.length > 0 && (
        <AbstractSourceFilmstrip
          potentialClips={[...filteredPotentialClips].sort((a, b) => a.timestamp - b.timestamp)}
          selectedFrameIndex={selectedFrameIndex}
          onSelectFrame={setSelectedFrameIndex}
          onFrameClick={handleFrameClick}
          onQuickAdd={handleAddClipFromFrame}
          onPointerDown={handleSourcePointerDown}
          isMaster={masterLayer === 'source'}
          // Only emit if source is master (slave can't emit)
          onActiveClipChange={masterLayer === 'source' ? handleSourceActiveClipChange : undefined}
          // Receive sync if any other layer is master (source is slave) - sync by frameUrl
          syncToFrameUrl={masterLayer !== 'source' && masterLayer !== null ? activeFrameUrl : null}
          showInsertionPoint={insertionPointData}
        />
      )}

      {/* Segment Source Filmstrip - show segments based on active tab with position tracking */}
      <AbstractSegmentFilmstrip
        segments={filteredSegments}
        digestId={digest.id}
        authToken={authToken ?? undefined}
        onAddToSequence={handleAddSegmentToSequence}
        onSetAsHook={(segmentId) => handleSetAsHook(segmentId, true)}
        activeTab={activeTab}
        onPointerDown={handleSegmentsPointerDown}
        isMaster={masterLayer === 'segments'}
        onActiveSegmentChange={masterLayer === 'segments' ? handleSegmentsActiveSegmentChange : undefined}
        syncToFrameUrl={masterLayer !== 'segments' && masterLayer !== null ? activeFrameUrl : null}
        syncToTimestamp={masterLayer !== 'segments' && masterLayer !== null ? activeTimestamp : null}
      />

      {/* Sequence filmstrip - hook copy first, then chronological order (original hook stays in position) */}
      <AbstractSequenceFilmstrip
        clips={[...clips]
          .sort((a, b) => {
            // Only hook COPIES (with hookSourceClipId) go first, original hook stays in chronological position
            const aIsHookCopy = !!a.hookSourceClipId;
            const bIsHookCopy = !!b.hookSourceClipId;
            if (aIsHookCopy !== bIsHookCopy) {
              return aIsHookCopy ? -1 : 1;
            }
            return a.startTime - b.startTime;
          })
          .map((c) => ({
            ...c,
            frameUrl: getClipThumbnailUrl(c),
          }))}
        digestId={digest.id}
        authToken={authToken ?? undefined}
        onRemoveClip={handleDeleteClip}
        onToggleInclude={handleToggleInclude}
        onSetAsHook={handleSetAsHook}
        onPointerDown={handleSequencePointerDown}
        isMaster={masterLayer === 'sequence'}
        // Only emit if sequence is master (slave can't emit)
        onActiveClipChange={masterLayer === 'sequence' ? handleSequenceActiveClipChange : undefined}
        // Receive sync if any other layer is master (sequence is slave) - sync by frameUrl
        syncToFrameUrl={masterLayer !== 'sequence' && masterLayer !== null ? activeFrameUrl : null}
        showInsertionPoint={insertionPointData}
        mergedStats={mergedClipStats}
      />

      {/* Timeline (collapsible) */}
      {videoDuration > 0 && (
        <div>
          <button
            onClick={() => setShowTimeline(!showTimeline)}
            className="flex items-center gap-1 text-xs text-gray-400 hover:text-white transition-colors mb-1"
          >
            <svg
              className={`w-3 h-3 transition-transform ${showTimeline ? 'rotate-90' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            Timeline
          </button>
          {showTimeline && (
            <AbstractTimeline
              clips={clips.map((c) => ({
                ...c,
                frameUrl: getClipThumbnailUrl(c),
              }))}
              videoDuration={videoDuration}
              currentTime={currentTime}
              onClipClick={handleTimelineClipClick}
              isMaster={masterLayer === 'timeline'}
              onPointerDown={handleTimelinePointerDown}
              insertionPoint={insertionPointData ? {
                timestamp: insertionPointData.timestamp,
                percentage: insertionPointData.timelinePercentage,
              } : null}
              mergedStats={mergedClipStats}
            />
          )}
        </div>
      )}

      {/* Transcript panel (collapsible at bottom) */}
      {transcript.length > 0 && (
        <details className="bg-gray-800 rounded-lg">
          <summary className="p-2 text-xs text-gray-400 hover:text-white cursor-pointer flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            Transcript {editedSegments.size > 0 && `(${editedSegments.size} edited)`}
          </summary>
          <div className="h-[250px] border-t border-gray-700">
            <AbstractTranscriptPanel
              transcript={transcript}
              clips={clips}
              editedSegments={editedSegments}
              onEditSegment={handleEditSegment}
              onJumpToTime={handleJumpToTime}
              currentTime={currentTime}
            />
          </div>
        </details>
      )}
    </div>
  );
}

export default AbstractView;
