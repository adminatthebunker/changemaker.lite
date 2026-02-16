import { useState, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useApi } from '../hooks/useApi';
import type { PublicMedia, PlaylistDetail } from '../types';

interface EditPlaylistVideosModalProps {
  isOpen: boolean;
  onClose: () => void;
  playlistId: number;
  playlistName: string;
  onUpdated: () => void;
}

interface SortableVideoItemProps {
  video: PublicMedia;
  onRemove: () => void;
  removing: boolean;
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getDisplayTitle(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/\[.*?\]/g, '')
    .trim();
}

function SortableVideoItem({ video, onRemove, removing }: SortableVideoItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: video.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const displayTitle = getDisplayTitle(video.filename);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 bg-gray-800 rounded-lg p-3 ${isDragging ? 'ring-2 ring-purple-500' : ''}`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="p-1.5 hover:bg-gray-700 rounded cursor-grab active:cursor-grabbing flex-shrink-0"
      >
        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
        </svg>
      </button>

      {/* Thumbnail */}
      <div className="w-20 h-12 bg-gray-700 rounded overflow-hidden flex-shrink-0">
        {video.thumbnailPath ? (
          <img
            src={`/api/public/media/${video.id}/thumbnail`}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-medium truncate">{displayTitle}</p>
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span>{formatDuration(video.durationSeconds)}</span>
          {video.quality && (
            <span className="bg-purple-600/50 px-1.5 py-0.5 rounded">{video.quality}</span>
          )}
        </div>
      </div>

      {/* Remove button */}
      <button
        onClick={onRemove}
        disabled={removing}
        className="p-1.5 hover:bg-red-600/20 hover:text-red-400 rounded transition-colors disabled:opacity-50 flex-shrink-0"
        title="Remove from playlist"
      >
        {removing ? (
          <div className="w-4 h-4 animate-spin rounded-full border-2 border-gray-500 border-t-transparent"></div>
        ) : (
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        )}
      </button>
    </div>
  );
}

export function EditPlaylistVideosModal({
  isOpen,
  onClose,
  playlistId,
  playlistName,
  onUpdated,
}: EditPlaylistVideosModalProps) {
  const { get, put, del } = useApi();
  const [videos, setVideos] = useState<PublicMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    if (isOpen) {
      loadPlaylist();
    }
  }, [isOpen, playlistId]);

  const loadPlaylist = async () => {
    setLoading(true);
    try {
      const details = await get<PlaylistDetail>(`/api/playlists/${playlistId}`);
      setVideos(details.videos);
      setHasChanges(false);
    } catch (err) {
      console.error('Failed to load playlist:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = videos.findIndex((v) => v.id === active.id);
      const newIndex = videos.findIndex((v) => v.id === over.id);
      setVideos(arrayMove(videos, oldIndex, newIndex));
      setHasChanges(true);
    }
  };

  const handleRemoveVideo = async (mediaId: number) => {
    setRemovingId(mediaId);
    try {
      await del(`/api/playlists/${playlistId}/videos/${mediaId}`);
      setVideos((prev) => prev.filter((v) => v.id !== mediaId));
      onUpdated();
    } catch (err) {
      console.error('Failed to remove video:', err);
      alert('Failed to remove video from playlist');
    } finally {
      setRemovingId(null);
    }
  };

  const handleSaveOrder = async () => {
    setSaving(true);
    try {
      const items = videos.map((v, index) => ({ mediaId: v.id, position: index }));
      await put(`/api/playlists/${playlistId}/videos/reorder`, { items });
      setHasChanges(false);
      onUpdated();
    } catch (err) {
      console.error('Failed to save order:', err);
      alert('Failed to save video order');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (hasChanges) {
      if (confirm('You have unsaved changes. Are you sure you want to close?')) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-800 flex-shrink-0">
          <div>
            <h2 className="text-xl font-semibold text-white">Edit Videos</h2>
            <p className="text-sm text-gray-400">{playlistName}</p>
          </div>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : videos.length === 0 ? (
            <div className="text-center py-12">
              <svg className="w-12 h-12 mx-auto text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <p className="text-gray-400">No videos in this playlist</p>
              <p className="text-sm text-gray-500 mt-1">Add videos from the Videos page</p>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={videos.map((v) => v.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {videos.map((video) => (
                    <SortableVideoItem
                      key={video.id}
                      video={video}
                      onRemove={() => handleRemoveVideo(video.id)}
                      removing={removingId === video.id}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-gray-800 flex-shrink-0">
          <p className="text-sm text-gray-500">
            {videos.length} video{videos.length !== 1 ? 's' : ''} - Drag to reorder
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={handleClose}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              {hasChanges ? 'Cancel' : 'Close'}
            </button>
            {hasChanges && (
              <button
                onClick={handleSaveOrder}
                disabled={saving}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Order'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
