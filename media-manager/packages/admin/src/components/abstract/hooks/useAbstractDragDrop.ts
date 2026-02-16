import { useState, useCallback } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  DragOverlay,
} from '@dnd-kit/core';
import {
  arrayMove,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';

export interface DraggableClip {
  id: number;
  clipType: 'hook' | 'intro' | 'action' | 'climax' | 'highlight';
  startTime: number;
  endTime: number;
  duration: number;
  sequenceOrder: number;
  isIncluded: number;
  isHook: number; // 1 = this clip is the cinematic hook (teaser at start)
  hookSourceClipId?: number | null; // If set, this is a hook copy cloned from the referenced clip
  frameUrl?: string;
  // Optional fields for tooltip
  position?: string | null;
  tags?: string[] | null;
  reason?: string | null;
  interestScore?: number | null;
}

export interface PotentialClipDragItem {
  type: 'potential';
  frameIndex: number;
  timestamp: number;
  keyMomentType: string | null;
  visualInterestScore: number;
  frameUrl: string;
}

export interface SequenceClipDragItem {
  type: 'sequence';
  clip: DraggableClip;
}

export type DragItem = PotentialClipDragItem | SequenceClipDragItem;

export interface UseAbstractDragDropProps {
  clips: DraggableClip[];
  onReorderClips: (clipIds: number[]) => Promise<void>;
  onAddClipFromFrame: (frameIndex: number) => Promise<void>;
  onRemoveClip?: (clipId: number) => Promise<void>;
}

export interface UseAbstractDragDropReturn {
  // DndContext props
  sensors: ReturnType<typeof useSensors>;
  handleDragStart: (event: DragStartEvent) => void;
  handleDragOver: (event: DragOverEvent) => void;
  handleDragEnd: (event: DragEndEvent) => void;

  // State
  activeItem: DragItem | null;
  isDraggingOverSequence: boolean;

  // Helpers
  DndContextComponent: typeof DndContext;
  DragOverlayComponent: typeof DragOverlay;
}

export function useAbstractDragDrop({
  clips,
  onReorderClips,
  onAddClipFromFrame,
}: UseAbstractDragDropProps): UseAbstractDragDropReturn {
  const [activeItem, setActiveItem] = useState<DragItem | null>(null);
  const [isDraggingOverSequence, setIsDraggingOverSequence] = useState(false);

  // Set up sensors for both pointer and keyboard
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // Start drag after moving 5px
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle drag start
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { active } = event;
    const data = active.data.current as DragItem | undefined;

    if (data) {
      setActiveItem(data);
    }
  }, []);

  // Handle drag over (for detecting when hovering over sequence area)
  const handleDragOver = useCallback((event: DragOverEvent) => {
    const { over } = event;

    // Check if we're over the sequence droppable area
    if (over?.id === 'sequence-droppable') {
      setIsDraggingOverSequence(true);
    } else {
      setIsDraggingOverSequence(false);
    }
  }, []);

  // Handle drag end
  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveItem(null);
    setIsDraggingOverSequence(false);

    if (!over) return;

    const activeData = active.data.current as DragItem | undefined;

    if (!activeData) return;

    // Case 1: Dragging a potential clip to the sequence area
    if (activeData.type === 'potential' && over.id === 'sequence-droppable') {
      await onAddClipFromFrame(activeData.frameIndex);
      return;
    }

    // Case 2: Reordering within the sequence
    if (activeData.type === 'sequence' && over.id !== active.id) {
      const oldIndex = clips.findIndex((c) => c.id === active.id);
      const newIndex = clips.findIndex((c) => c.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        const newOrder = arrayMove(clips, oldIndex, newIndex);
        await onReorderClips(newOrder.map((c) => c.id));
      }
    }
  }, [clips, onAddClipFromFrame, onReorderClips]);

  return {
    sensors,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    activeItem,
    isDraggingOverSequence,
    DndContextComponent: DndContext,
    DragOverlayComponent: DragOverlay,
  };
}

// Helper to create drag data for potential clips
export function createPotentialClipDragData(
  frameIndex: number,
  timestamp: number,
  keyMomentType: string | null,
  visualInterestScore: number,
  frameUrl: string
): PotentialClipDragItem {
  return {
    type: 'potential',
    frameIndex,
    timestamp,
    keyMomentType,
    visualInterestScore,
    frameUrl,
  };
}

// Helper to create drag data for sequence clips
export function createSequenceClipDragData(clip: DraggableClip): SequenceClipDragItem {
  return {
    type: 'sequence',
    clip,
  };
}

export default useAbstractDragDrop;
