import { useEffect, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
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

interface PlaylistCreator {
  id: number;
  username: string;
  role: 'admin' | 'user';
}

interface PlaylistSummary {
  id: number;
  name: string;
  description: string | null;
  isPublic: boolean;
  videoCount: number;
  totalDurationSeconds: number;
  viewCount: number;
  createdAt: string;
  creator: PlaylistCreator;
  isFeatured: boolean;
  featuredPosition: number | null;
}

interface FeaturedPlaylistItem {
  id: number;
  playlistId: number;
  position: number;
  featuredAt: string | null;
  playlist: {
    id: number;
    name: string;
    description: string | null;
    videoCount: number;
    totalDurationSeconds: number;
    viewCount: number;
    creator: PlaylistCreator;
  };
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

function SortableFeaturedItem({
  item,
  onUnfeature,
  loading,
}: {
  item: FeaturedPlaylistItem;
  onUnfeature: () => void;
  loading: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.playlistId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isAdminPlaylist = item.playlist.creator.role === 'admin';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex flex-col gap-3 md:flex-row md:items-center md:gap-4 bg-gray-800 rounded-lg p-4 ${isDragging ? 'ring-2 ring-purple-500' : ''}`}
    >
      <div className="flex items-center gap-3 md:gap-4">
        {/* Drag handle */}
        <button
          {...attributes}
          {...listeners}
          className="p-2 hover:bg-gray-700 rounded cursor-grab active:cursor-grabbing"
        >
          <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
          </svg>
        </button>

        {/* Position */}
        <div className="w-8 h-8 bg-purple-600 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
          {item.position + 1}
        </div>

        {/* Playlist name - mobile only inline */}
        <h3 className="font-medium text-white truncate md:hidden">{item.playlist.name}</h3>
      </div>

      {/* Playlist info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="font-medium text-white truncate hidden md:block">{item.playlist.name}</h3>
          {isAdminPlaylist && (
            <span className="bg-gradient-to-r from-yellow-500 to-amber-600 text-white text-xs px-2 py-0.5 rounded font-medium flex-shrink-0">
              Admin's Choice
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm text-gray-400">
          <span>by {item.playlist.creator.username}</span>
          <span>{item.playlist.videoCount} videos</span>
          <span>{formatDuration(item.playlist.totalDurationSeconds)}</span>
          <span>{item.playlist.viewCount} views</span>
        </div>
      </div>

      {/* Unfeature button */}
      <button
        onClick={onUnfeature}
        disabled={loading}
        className="px-3 py-1.5 bg-red-600/20 text-red-400 hover:bg-red-600/30 rounded-lg text-sm transition-colors disabled:opacity-50 self-end md:self-auto"
      >
        Unfeature
      </button>
    </div>
  );
}

export default function FeaturedPlaylists() {
  const [featuredPlaylists, setFeaturedPlaylists] = useState<FeaturedPlaylistItem[]>([]);
  const [allPlaylists, setAllPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingAll, setLoadingAll] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [search, setSearch] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    loadFeaturedPlaylists();
    loadAllPlaylists();
  }, []);

  const loadFeaturedPlaylists = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await fetch('/api/admin/playlists/featured', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setFeaturedPlaylists(data.data || []);
    } catch (err) {
      console.error('Failed to load featured playlists:', err);
      setFeaturedPlaylists([]);
    } finally {
      setLoading(false);
    }
  };

  const loadAllPlaylists = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await fetch('/api/admin/playlists?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      setAllPlaylists(data.data || []);
    } catch (err) {
      console.error('Failed to load all playlists:', err);
      setAllPlaylists([]);
    } finally {
      setLoadingAll(false);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = featuredPlaylists.findIndex((p) => p.playlistId === active.id);
      const newIndex = featuredPlaylists.findIndex((p) => p.playlistId === over.id);

      const newOrder = arrayMove(featuredPlaylists, oldIndex, newIndex).map((p, idx) => ({
        ...p,
        position: idx,
      }));
      setFeaturedPlaylists(newOrder);

      // Save to server
      await saveReorder(newOrder);
    }
  };

  const saveReorder = async (items: FeaturedPlaylistItem[]) => {
    setSavingOrder(true);
    try {
      const token = localStorage.getItem('accessToken');
      const reorderItems = items.map((p) => ({ playlistId: p.playlistId, position: p.position }));
      await fetch('/api/admin/playlists/featured/reorder', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items: reorderItems }),
      });
    } catch (err) {
      console.error('Failed to save reorder:', err);
    } finally {
      setSavingOrder(false);
    }
  };

  const handleFeature = async (playlistId: number) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      await fetch(`/api/admin/playlists/${playlistId}/feature`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      await Promise.all([loadFeaturedPlaylists(), loadAllPlaylists()]);
    } catch (err) {
      console.error('Failed to feature playlist:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnfeature = async (playlistId: number) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      await fetch(`/api/admin/playlists/${playlistId}/feature`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await Promise.all([loadFeaturedPlaylists(), loadAllPlaylists()]);
    } catch (err) {
      console.error('Failed to unfeature playlist:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // Filter non-featured playlists for the "Available" section
  const featuredIds = new Set(featuredPlaylists.map((p) => p.playlistId));
  const availablePlaylists = allPlaylists.filter(
    (p) =>
      !featuredIds.has(p.id) &&
      (search === '' || p.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl md:text-2xl font-bold">Featured Playlists</h2>
          <p className="text-gray-400 text-sm mt-1">
            Manage which playlists appear on the Curated page
          </p>
        </div>
        {savingOrder && (
          <span className="flex items-center gap-2 text-sm text-purple-400">
            <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-500"></span>
            Saving...
          </span>
        )}
      </div>

      {/* Featured Playlists */}
      <div className="bg-gray-900 rounded-lg p-4">
        <h3 className="text-lg font-semibold mb-4">
          Featured ({featuredPlaylists.length})
        </h3>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
          </div>
        ) : featuredPlaylists.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            No featured playlists yet. Add playlists from the list below.
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={featuredPlaylists.map((p) => p.playlistId)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2">
                {featuredPlaylists.map((item) => (
                  <SortableFeaturedItem
                    key={item.playlistId}
                    item={item}
                    onUnfeature={() => handleUnfeature(item.playlistId)}
                    loading={actionLoading}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}

        <p className="text-sm text-gray-500 mt-4">
          Drag and drop to reorder featured playlists
        </p>
      </div>

      {/* Available Playlists */}
      <div className="bg-gray-900 rounded-lg p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between mb-4">
          <h3 className="text-lg font-semibold">
            Available Playlists ({availablePlaylists.length})
          </h3>
          <input
            type="text"
            placeholder="Search playlists..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500 text-sm w-full md:w-64"
          />
        </div>

        {loadingAll ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
          </div>
        ) : availablePlaylists.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            {search ? 'No playlists match your search' : 'No public playlists available'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-h-[600px] overflow-y-auto">
            {availablePlaylists.map((playlist) => (
              <div
                key={playlist.id}
                className="bg-gray-800 rounded-lg overflow-hidden hover:ring-2 hover:ring-purple-500/50 transition-all group"
              >
                {/* Thumbnail area */}
                <div className="aspect-video bg-gradient-to-br from-purple-600/30 to-pink-600/30 relative flex items-center justify-center">
                  <svg className="w-12 h-12 text-purple-400/50" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                  </svg>
                  {/* Video count badge */}
                  <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs text-white">
                    {playlist.videoCount} video{playlist.videoCount !== 1 ? 's' : ''}
                  </div>
                  {/* Admin badge */}
                  {playlist.creator.role === 'admin' && (
                    <div className="absolute top-2 left-2 bg-gradient-to-r from-yellow-500 to-amber-600 px-2 py-1 rounded text-xs text-white font-medium">
                      Admin's Choice
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="p-3">
                  <h4 className="font-medium text-white truncate">{playlist.name}</h4>
                  <div className="flex items-center gap-2 mt-1 text-xs text-gray-400">
                    <span>by {playlist.creator.username}</span>
                    <span>•</span>
                    <span>{formatDuration(playlist.totalDurationSeconds)}</span>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-xs text-gray-500">{playlist.viewCount} views</span>
                    <button
                      onClick={() => handleFeature(playlist.id)}
                      disabled={actionLoading}
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs transition-colors disabled:opacity-50"
                    >
                      Feature
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
