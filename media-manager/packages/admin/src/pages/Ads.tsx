import { useState, useEffect } from 'react';
import { useSFWMode } from '../contexts/SFWContext';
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
import { AdFormModal } from '../components/AdFormModal';

interface Ad {
  id: number;
  type: 'make_account' | 'custom';
  variant: string | null;
  imagePath: string | null;
  linkUrl: string | null;
  title: string | null;
  visibility: 'everyone' | 'members_only' | 'non_members';
  isActive: boolean;
  position: number;
  impressionCount: number;
  clickCount: number;
  createdAt: string;
}

interface AdSettings {
  enabled: boolean;
  frequency: number;
  makeAccountEnabled: boolean;
}

interface Analytics {
  impressions: { today: number; week: number; month: number };
  clicks: { today: number; week: number; month: number };
  ctr: { today: string; week: string; month: string };
  ads: { total: number; active: number };
}

// Make Account ad variant display info
const MAKE_ACCOUNT_VARIANTS: Record<string, { title: string; gradient: string; icon: string }> = {
  playlist_promo: {
    title: 'Create Your Playlists',
    gradient: 'from-purple-600 to-pink-600',
    icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
  },
  chat_promo: {
    title: 'Join the Conversation',
    gradient: 'from-blue-600 to-cyan-600',
    icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
  },
  stats_promo: {
    title: 'Track Your Journey',
    gradient: 'from-green-600 to-emerald-600',
    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  },
  download_promo: {
    title: 'Download Content',
    gradient: 'from-orange-600 to-red-600',
    icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
  },
  adfree_promo: {
    title: 'Go Ad-Free',
    gradient: 'from-yellow-500 to-amber-600',
    icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z',
  },
};

function SortableAdCard({ ad, onToggle, onEdit, onDelete, sfwMode }: {
  ad: Ad;
  onToggle: (id: number) => void;
  onEdit: (ad: Ad) => void;
  onDelete: (id: number) => void;
  sfwMode: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: ad.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const ctr = ad.impressionCount > 0
    ? ((ad.clickCount / ad.impressionCount) * 100).toFixed(2)
    : '0.00';

  const variantInfo = ad.type === 'make_account' && ad.variant
    ? MAKE_ACCOUNT_VARIANTS[ad.variant]
    : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-gray-800 rounded-lg p-4 border ${ad.isActive ? 'border-gray-700' : 'border-gray-700/50 opacity-60'}`}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
        {/* Drag handle */}
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-2 hover:bg-gray-700 rounded self-start"
        >
          <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
          </svg>
        </div>

        {/* Preview */}
        <div className="w-full h-32 md:w-32 md:h-20 flex-shrink-0 rounded overflow-hidden bg-gray-900">
          {sfwMode && ad.type === 'custom' && ad.imagePath ? (
            <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
              <svg className="w-6 h-6 text-purple-400 mb-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="text-purple-300 text-[8px] font-medium">SFW Mode</span>
            </div>
          ) : ad.type === 'custom' && ad.imagePath ? (
            <img
              src={ad.imagePath}
              alt={ad.title || 'Ad'}
              className="w-full h-full object-cover"
            />
          ) : ad.type === 'make_account' && variantInfo ? (
            <div className={`w-full h-full bg-gradient-to-br ${variantInfo.gradient} flex items-center justify-center`}>
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={variantInfo.icon} />
              </svg>
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-600">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-medium text-white truncate">
              {ad.type === 'make_account' && variantInfo
                ? variantInfo.title
                : ad.title || 'Untitled Ad'}
            </h3>
            <span className={`px-2 py-0.5 text-xs rounded ${
              ad.type === 'make_account'
                ? 'bg-purple-500/20 text-purple-400'
                : 'bg-blue-500/20 text-blue-400'
            }`}>
              {ad.type === 'make_account' ? 'Make Account' : 'Custom'}
            </span>
            {!ad.isActive && (
              <span className="px-2 py-0.5 text-xs rounded bg-gray-600 text-gray-300">Inactive</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              {ad.impressionCount.toLocaleString()} impressions
            </span>
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
              </svg>
              {ad.clickCount.toLocaleString()} clicks
            </span>
            <span className="text-gray-500">CTR: {ctr}%</span>
          </div>

          <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
            <span className={`px-1.5 py-0.5 rounded ${
              ad.visibility === 'everyone'
                ? 'bg-green-500/20 text-green-400'
                : ad.visibility === 'members_only'
                ? 'bg-blue-500/20 text-blue-400'
                : 'bg-yellow-500/20 text-yellow-400'
            }`}>
              {ad.visibility === 'everyone' ? 'Everyone' : ad.visibility === 'members_only' ? 'Members Only' : 'Non-members'}
            </span>
            {ad.linkUrl && (
              <span className="truncate max-w-[200px]" title={ad.linkUrl}>
                {ad.linkUrl}
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 self-end md:self-auto">
          <button
            onClick={() => onToggle(ad.id)}
            className={`p-2 rounded transition-colors ${
              ad.isActive
                ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
            title={ad.isActive ? 'Disable' : 'Enable'}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {ad.isActive ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
              )}
            </svg>
          </button>

          {ad.type === 'custom' && (
            <>
              <button
                onClick={() => onEdit(ad)}
                className="p-2 rounded bg-gray-700 text-gray-300 hover:bg-gray-600 transition-colors"
                title="Edit"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                onClick={() => onDelete(ad.id)}
                className="p-2 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                title="Delete"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Ads() {
  const { sfwMode } = useSFWMode();
  const [settings, setSettings] = useState<AdSettings>({ enabled: true, frequency: 4, makeAccountEnabled: true });
  const [ads, setAds] = useState<Ad[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<Ad | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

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
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };

      const [settingsRes, adsRes, analyticsRes] = await Promise.all([
        fetch('/api/admin/ads/settings', { headers }),
        fetch('/api/admin/ads', { headers }),
        fetch('/api/admin/ads/analytics', { headers }),
      ]);

      if (settingsRes.ok) {
        setSettings(await settingsRes.json());
      }
      if (adsRes.ok) {
        const data = await adsRes.json();
        setAds(data.data);
      }
      if (analyticsRes.ok) {
        setAnalytics(await analyticsRes.json());
      }
    } catch (error) {
      console.error('Failed to load ads data:', error);
    } finally {
      setLoading(false);
    }
  };

  const updateSettings = async (updates: Partial<AdSettings>) => {
    setSettingsSaving(true);
    try {
      const token = localStorage.getItem('accessToken');
      await fetch('/api/admin/ads/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      setSettings(prev => ({ ...prev, ...updates }));
    } catch (error) {
      console.error('Failed to update settings:', error);
    } finally {
      setSettingsSaving(false);
    }
  };

  const toggleAd = async (id: number) => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`/api/admin/ads/${id}/toggle`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAds(prev => prev.map(ad =>
          ad.id === id ? { ...ad, isActive: data.isActive } : ad
        ));
      }
    } catch (error) {
      console.error('Failed to toggle ad:', error);
    }
  };

  const deleteAd = async (id: number) => {
    if (!confirm('Are you sure you want to delete this ad? This cannot be undone.')) {
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`/api/admin/ads/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setAds(prev => prev.filter(ad => ad.id !== id));
      }
    } catch (error) {
      console.error('Failed to delete ad:', error);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = ads.findIndex(ad => ad.id === active.id);
      const newIndex = ads.findIndex(ad => ad.id === over.id);

      const newAds = arrayMove(ads, oldIndex, newIndex);
      setAds(newAds);

      // Update positions on server
      try {
        const token = localStorage.getItem('accessToken');
        await fetch('/api/admin/ads/reorder', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            items: newAds.map((ad, index) => ({ id: ad.id, position: index })),
          }),
        });
      } catch (error) {
        console.error('Failed to reorder ads:', error);
        loadData(); // Reload to revert
      }
    }
  };

  const handleFormSave = async () => {
    setIsFormOpen(false);
    setEditingAd(null);
    await loadData();
  };

  const makeAccountAds = ads.filter(ad => ad.type === 'make_account');
  const customAds = ads.filter(ad => ad.type === 'custom');

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-white">Advertisements</h1>
          <p className="text-gray-400 text-sm mt-1">Manage ads displayed in the video feed</p>
        </div>
        <button
          onClick={() => setIsFormOpen(true)}
          className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors flex items-center gap-2 self-start md:self-auto"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Create Custom Ad
        </button>
      </div>

      {/* Analytics Summary */}
      {analytics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-sm text-gray-400 mb-1">Impressions Today</div>
            <div className="text-2xl font-bold text-white">{analytics.impressions.today.toLocaleString()}</div>
            <div className="text-xs text-gray-500 mt-1">Week: {analytics.impressions.week.toLocaleString()}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-sm text-gray-400 mb-1">Clicks Today</div>
            <div className="text-2xl font-bold text-white">{analytics.clicks.today.toLocaleString()}</div>
            <div className="text-xs text-gray-500 mt-1">Week: {analytics.clicks.week.toLocaleString()}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-sm text-gray-400 mb-1">CTR Today</div>
            <div className="text-2xl font-bold text-white">{analytics.ctr.today}%</div>
            <div className="text-xs text-gray-500 mt-1">Week: {analytics.ctr.week}%</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="text-sm text-gray-400 mb-1">Active Ads</div>
            <div className="text-2xl font-bold text-white">{analytics.ads.active}</div>
            <div className="text-xs text-gray-500 mt-1">Total: {analytics.ads.total}</div>
          </div>
        </div>
      )}

      {/* Settings */}
      <div className="bg-gray-800 rounded-lg p-6 border border-gray-700">
        <h2 className="text-lg font-semibold text-white mb-4">Settings</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Master toggle */}
          <div className="flex items-center justify-between">
            <div>
              <div className="text-white font-medium">Ads Enabled</div>
              <div className="text-sm text-gray-400">Show ads in video feed</div>
            </div>
            <button
              onClick={() => updateSettings({ enabled: !settings.enabled })}
              disabled={settingsSaving}
              className={`relative w-12 h-6 rounded-full transition-colors ${
                settings.enabled ? 'bg-purple-600' : 'bg-gray-600'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                settings.enabled ? 'left-7' : 'left-1'
              }`} />
            </button>
          </div>

          {/* Frequency */}
          <div>
            <div className="text-white font-medium mb-2">Ad Frequency</div>
            <select
              value={settings.frequency}
              onChange={(e) => updateSettings({ frequency: parseInt(e.target.value) })}
              disabled={settingsSaving}
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              <option value={3}>Every 3 videos</option>
              <option value={4}>Every 4 videos</option>
              <option value={5}>Every 5 videos</option>
              <option value={6}>Every 6 videos</option>
              <option value={8}>Every 8 videos</option>
              <option value={10}>Every 10 videos</option>
            </select>
          </div>

          {/* Make Account ads toggle */}
          <div className="flex items-center justify-between">
            <div>
              <div className="text-white font-medium">Make Account Ads</div>
              <div className="text-sm text-gray-400">Show signup prompts</div>
            </div>
            <button
              onClick={() => updateSettings({ makeAccountEnabled: !settings.makeAccountEnabled })}
              disabled={settingsSaving}
              className={`relative w-12 h-6 rounded-full transition-colors ${
                settings.makeAccountEnabled ? 'bg-purple-600' : 'bg-gray-600'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                settings.makeAccountEnabled ? 'left-7' : 'left-1'
              }`} />
            </button>
          </div>
        </div>
      </div>

      {/* Make Account Ads Section */}
      {settings.makeAccountEnabled && makeAccountAds.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-white mb-3">Make Account Ads</h2>
          <p className="text-sm text-gray-400 mb-4">Pre-built promotional ads shown to non-registered users</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {makeAccountAds.map(ad => {
              const variantInfo = ad.variant ? MAKE_ACCOUNT_VARIANTS[ad.variant] : null;
              return (
                <div
                  key={ad.id}
                  className={`bg-gray-800 rounded-lg overflow-hidden border ${
                    ad.isActive ? 'border-gray-700' : 'border-gray-700/50 opacity-60'
                  }`}
                >
                  <div className={`h-24 bg-gradient-to-br ${variantInfo?.gradient || 'from-gray-600 to-gray-700'} flex items-center justify-center`}>
                    {variantInfo && (
                      <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={variantInfo.icon} />
                      </svg>
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-medium text-white">{variantInfo?.title || ad.title}</h3>
                      <button
                        onClick={() => toggleAd(ad.id)}
                        className={`p-1.5 rounded transition-colors ${
                          ad.isActive
                            ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                            : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                        }`}
                        title={ad.isActive ? 'Disable' : 'Enable'}
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          {ad.isActive ? (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          ) : (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          )}
                        </svg>
                      </button>
                    </div>
                    <div className="text-sm text-gray-400">
                      {ad.impressionCount.toLocaleString()} impressions / {ad.clickCount.toLocaleString()} clicks
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Ads Section */}
      <div>
        <h2 className="text-lg font-semibold text-white mb-3">Custom Ads</h2>
        <p className="text-sm text-gray-400 mb-4">Admin-created ads with custom images and links. Drag to reorder.</p>

        {customAds.length === 0 ? (
          <div className="bg-gray-800 rounded-lg p-8 text-center border border-gray-700">
            <svg className="w-16 h-16 text-gray-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
            </svg>
            <p className="text-gray-400">No custom ads yet</p>
            <p className="text-sm text-gray-500 mt-1">Create your first custom ad to start promoting</p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={customAds.map(a => a.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {customAds.map(ad => (
                  <SortableAdCard
                    key={ad.id}
                    ad={ad}
                    onToggle={toggleAd}
                    onEdit={(ad) => {
                      setEditingAd(ad);
                      setIsFormOpen(true);
                    }}
                    onDelete={deleteAd}
                    sfwMode={sfwMode}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Form Modal */}
      <AdFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAd(null);
        }}
        onSave={handleFormSave}
        existingAd={editingAd}
      />
    </div>
  );
}
