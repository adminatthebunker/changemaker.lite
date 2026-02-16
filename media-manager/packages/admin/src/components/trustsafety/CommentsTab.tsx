import { useEffect, useState } from 'react';

interface Comment {
  id: number;
  mediaId: number;
  sessionId: string;
  userId?: number | null;
  content: string;
  createdAt: string;
  moderationStatus?: 'pending' | 'approved' | 'rejected';
  moderatedAt?: string | null;
  mediaFilename?: string | null;
  username?: string | null;
  safetyStatus?: 'pending' | 'safe' | 'flagged' | 'error';
  safetyCategories?: string[] | null;
  safetyReasoning?: string | null;
  safetyCheckedAt?: string | null;
  isHidden?: boolean;
  hiddenAt?: string | null;
  hiddenReason?: string | null;
}

interface SafetyStats {
  pending: number;
  safe: number;
  flagged: number;
  error: number;
  pendingModeration: number;
  hiddenComments: number;
  ollamaHealthy: boolean;
}

interface ModerationSettings {
  wordFilterEnabled: boolean;
  wordFilterLevel: 'off' | 'low' | 'medium' | 'high';
  wordFilterAction: 'flag' | 'hide' | 'block';
  autoHideAiFlagged: boolean;
  autoHideCategories: string[];
  linkBlockingEnabled: boolean;
  linkBlockingAction: 'flag' | 'hide' | 'block';
  duplicateDetectionEnabled: boolean;
  duplicateDetectionMinutes: number;
  rateLimitEnabled: boolean;
  rateLimitPerHour: number;
  showHiddenPlaceholder: boolean;
}

interface CustomWord {
  id: number;
  word: string;
  createdAt: string | null;
}

const CATEGORY_NAMES: Record<string, string> = {
  S1: 'Violent Crimes',
  S2: 'Non-Violent Crimes',
  S3: 'Sex-Related Crimes',
  S4: 'Child Sexual Exploitation',
  S5: 'Defamation',
  S6: 'Specialized Advice',
  S7: 'Privacy',
  S8: 'Intellectual Property',
  S9: 'Indiscriminate Weapons',
  S10: 'Hate',
  S11: 'Suicide & Self-Harm',
  S12: 'Sexual Content',
  S13: 'Elections',
};

const ALL_CATEGORIES = Object.keys(CATEGORY_NAMES);

const HIDDEN_REASON_LABELS: Record<string, string> = {
  ai_flagged: 'AI Flagged',
  word_filter: 'Word Filter',
  spam: 'Spam',
  manual: 'Manual',
  rate_limit: 'Rate Limit',
  duplicate: 'Duplicate',
  link: 'Contains Link',
};

export function CommentsTab() {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'flagged' | 'hidden'>('flagged');
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [safetyStats, setSafetyStats] = useState<SafetyStats | null>(null);
  const [expandedReasoning, setExpandedReasoning] = useState<number | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<ModerationSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const [customWords, setCustomWords] = useState<CustomWord[]>([]);
  const [newWord, setNewWord] = useState('');
  const [showWordList, setShowWordList] = useState(false);

  const fetchComments = async () => {
    try {
      let endpoint = '/api/admin/comments';
      if (filter === 'flagged') {
        endpoint = '/api/admin/comments/flagged';
      } else if (filter === 'pending') {
        endpoint = '/api/admin/comments?status=pending';
      } else if (filter === 'hidden') {
        endpoint = '/api/admin/comments/hidden';
      }

      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setComments(data.data || []);
    } catch (err) {
      console.error('Failed to fetch comments:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchSafetyStats = async () => {
    try {
      const response = await fetch('/api/admin/safety/stats', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setSafetyStats(data);
    } catch (err) {
      console.error('Failed to fetch safety stats:', err);
    }
  };

  const fetchSettings = async () => {
    setSettingsLoading(true);
    try {
      const response = await fetch('/api/admin/moderation/settings', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setSettings(data);
    } catch (err) {
      console.error('Failed to fetch settings:', err);
    } finally {
      setSettingsLoading(false);
    }
  };

  const fetchWordLists = async () => {
    try {
      const response = await fetch('/api/admin/moderation/word-lists', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      setCustomWords(data.custom || []);
    } catch (err) {
      console.error('Failed to fetch word lists:', err);
    }
  };

  const saveSettings = async () => {
    if (!settings) return;
    setSettingsSaving(true);
    try {
      await fetch('/api/admin/moderation/settings', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(settings),
      });
    } catch (err) {
      console.error('Failed to save settings:', err);
    } finally {
      setSettingsSaving(false);
    }
  };

  const addCustomWord = async () => {
    if (!newWord.trim()) return;
    try {
      await fetch('/api/admin/moderation/word-lists', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ word: newWord.trim() }),
      });
      setNewWord('');
      await fetchWordLists();
    } catch (err) {
      console.error('Failed to add word:', err);
    }
  };

  const removeCustomWord = async (id: number) => {
    try {
      await fetch(`/api/admin/moderation/word-lists/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchWordLists();
    } catch (err) {
      console.error('Failed to remove word:', err);
    }
  };

  useEffect(() => {
    fetchComments();
    fetchSafetyStats();
  }, [filter]);

  useEffect(() => {
    if (showSettings && !settings) {
      fetchSettings();
      fetchWordLists();
    }
  }, [showSettings]);

  const handleApprove = async (commentId: number) => {
    setActionLoading(commentId);
    try {
      await fetch(`/api/admin/comments/${commentId}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchComments();
    } catch (err) {
      console.error('Failed to approve comment:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (commentId: number, deleteIt: boolean = false) => {
    if (deleteIt && !confirm('Delete this comment permanently?')) return;
    setActionLoading(commentId);
    try {
      await fetch(`/api/admin/comments/${commentId}/reject`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deleteComment: deleteIt }),
      });
      await fetchComments();
    } catch (err) {
      console.error('Failed to reject comment:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleMarkSafe = async (commentId: number) => {
    setActionLoading(commentId);
    try {
      await fetch(`/api/admin/comments/${commentId}/mark-safe`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchComments();
      await fetchSafetyStats();
    } catch (err) {
      console.error('Failed to mark comment safe:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleRecheck = async (commentId: number) => {
    setActionLoading(commentId);
    try {
      await fetch(`/api/admin/comments/${commentId}/recheck`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchComments();
      await fetchSafetyStats();
    } catch (err) {
      console.error('Failed to recheck comment:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleUnhide = async (commentId: number) => {
    setActionLoading(commentId);
    try {
      await fetch(`/api/admin/comments/${commentId}/unhide`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchComments();
    } catch (err) {
      console.error('Failed to unhide comment:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString();
  };

  const truncateId = (id: string) => {
    return `${id.substring(0, 8)}...`;
  };

  const getStatusBadge = (comment: Comment) => {
    if (comment.isHidden) {
      const reason = comment.hiddenReason ? HIDDEN_REASON_LABELS[comment.hiddenReason] || comment.hiddenReason : 'Hidden';
      return <span className="px-2 py-1 bg-orange-600/20 text-orange-400 rounded text-xs">Hidden: {reason}</span>;
    }

    if (filter === 'flagged' && comment.safetyStatus === 'flagged') {
      return <span className="px-2 py-1 bg-amber-600/20 text-amber-400 rounded text-xs">Flagged by AI</span>;
    }

    const status = comment.moderationStatus || 'pending';
    switch (status) {
      case 'pending':
        return <span className="px-2 py-1 bg-yellow-600/20 text-yellow-400 rounded text-xs">Pending</span>;
      case 'approved':
        return <span className="px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs">Approved</span>;
      case 'rejected':
        return <span className="px-2 py-1 bg-red-600/20 text-red-400 rounded text-xs">Rejected</span>;
      default:
        return <span className="px-2 py-1 bg-gray-600/20 text-gray-400 rounded text-xs">{status}</span>;
    }
  };

  const getCategoryNames = (categories: string[] | null | undefined): string => {
    if (!categories || categories.length === 0) return 'Unknown';
    return categories.map((c) => CATEGORY_NAMES[c] || c).join(', ');
  };

  const updateSetting = <K extends keyof ModerationSettings>(key: K, value: ModerationSettings[K]) => {
    if (!settings) return;
    setSettings({ ...settings, [key]: value });
  };

  const toggleCategory = (category: string) => {
    if (!settings) return;
    const current = settings.autoHideCategories || [];
    if (current.includes(category)) {
      setSettings({ ...settings, autoHideCategories: current.filter(c => c !== category) });
    } else {
      setSettings({ ...settings, autoHideCategories: [...current, category] });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex items-center justify-end gap-3">
        <button
          onClick={() => setShowSettings(!showSettings)}
          className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-colors ${
            showSettings
              ? 'bg-purple-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Settings
        </button>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
        >
          <option value="flagged">AI Flagged</option>
          <option value="hidden">Hidden Comments</option>
          <option value="pending">Pending Review</option>
          <option value="all">All Comments</option>
        </select>
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div className="bg-gray-800 rounded-lg p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold">Moderation Settings</h3>
            <button
              onClick={saveSettings}
              disabled={settingsSaving || settingsLoading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
            >
              {settingsSaving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          {settingsLoading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
            </div>
          ) : settings ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Word Filter */}
              <div className="bg-gray-700/50 rounded-lg p-4 space-y-4">
                <h4 className="font-medium text-lg flex items-center gap-2">
                  <svg className="w-5 h-5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  Word Filter
                </h4>

                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.wordFilterEnabled}
                    onChange={(e) => updateSetting('wordFilterEnabled', e.target.checked)}
                    className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                  />
                  <span>Enable Word Filter</span>
                </label>

                {settings.wordFilterEnabled && (
                  <>
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">Filter Level</label>
                      <div className="flex gap-2">
                        {(['low', 'medium', 'high'] as const).map((level) => (
                          <button
                            key={level}
                            onClick={() => updateSetting('wordFilterLevel', level)}
                            className={`px-4 py-2 rounded-lg capitalize transition-colors ${
                              settings.wordFilterLevel === level
                                ? 'bg-purple-600 text-white'
                                : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                            }`}
                          >
                            {level}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm text-gray-400 mb-2">On Match</label>
                      <select
                        value={settings.wordFilterAction}
                        onChange={(e) => updateSetting('wordFilterAction', e.target.value as 'flag' | 'hide' | 'block')}
                        className="w-full bg-gray-600 text-white rounded-lg px-3 py-2 border border-gray-500"
                      >
                        <option value="flag">Flag for Review</option>
                        <option value="hide">Auto-Hide</option>
                        <option value="block">Block Submission</option>
                      </select>
                    </div>

                    <button
                      onClick={() => setShowWordList(!showWordList)}
                      className="text-purple-400 hover:text-purple-300 text-sm flex items-center gap-1"
                    >
                      <svg className={`w-4 h-4 transition-transform ${showWordList ? 'rotate-90' : ''}`} fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                      </svg>
                      Manage Custom Words ({customWords.length})
                    </button>

                    {showWordList && (
                      <div className="bg-gray-800 rounded-lg p-3 space-y-3">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newWord}
                            onChange={(e) => setNewWord(e.target.value)}
                            placeholder="Add custom word..."
                            className="flex-1 bg-gray-700 text-white rounded px-3 py-2 text-sm"
                            onKeyDown={(e) => e.key === 'Enter' && addCustomWord()}
                          />
                          <button
                            onClick={addCustomWord}
                            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm"
                          >
                            Add
                          </button>
                        </div>
                        {customWords.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {customWords.map((word) => (
                              <span
                                key={word.id}
                                className="inline-flex items-center gap-1 px-2 py-1 bg-gray-700 rounded text-sm"
                              >
                                {word.word}
                                <button
                                  onClick={() => removeCustomWord(word.id)}
                                  className="text-gray-400 hover:text-red-400"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-gray-500 text-sm">No custom words added</p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* AI Moderation */}
              <div className="bg-gray-700/50 rounded-lg p-4 space-y-4">
                <h4 className="font-medium text-lg flex items-center gap-2">
                  <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  AI Moderation
                </h4>

                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.autoHideAiFlagged}
                    onChange={(e) => updateSetting('autoHideAiFlagged', e.target.checked)}
                    className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                  />
                  <span>Auto-Hide AI Flagged Comments</span>
                </label>

                {settings.autoHideAiFlagged && (
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Auto-hide for these categories:</label>
                    <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                      {ALL_CATEGORIES.map((cat) => (
                        <label key={cat} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={settings.autoHideCategories.includes(cat)}
                            onChange={() => toggleCategory(cat)}
                            disabled={cat === 'S4'}
                            className="w-4 h-4 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500 disabled:opacity-50"
                          />
                          <span className={cat === 'S4' ? 'text-gray-400' : ''}>
                            {cat}: {CATEGORY_NAMES[cat]}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Spam Protection */}
              <div className="bg-gray-700/50 rounded-lg p-4 space-y-4">
                <h4 className="font-medium text-lg flex items-center gap-2">
                  <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  </svg>
                  Spam Protection
                </h4>

                <div className="space-y-3">
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.linkBlockingEnabled}
                      onChange={(e) => updateSetting('linkBlockingEnabled', e.target.checked)}
                      className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                    />
                    <span>Block External Links</span>
                  </label>

                  {settings.linkBlockingEnabled && (
                    <div className="ml-8">
                      <select
                        value={settings.linkBlockingAction}
                        onChange={(e) => updateSetting('linkBlockingAction', e.target.value as 'flag' | 'hide' | 'block')}
                        className="bg-gray-600 text-white rounded px-3 py-1 text-sm border border-gray-500"
                      >
                        <option value="flag">Flag for Review</option>
                        <option value="hide">Auto-Hide</option>
                        <option value="block">Block Submission</option>
                      </select>
                    </div>
                  )}

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.duplicateDetectionEnabled}
                      onChange={(e) => updateSetting('duplicateDetectionEnabled', e.target.checked)}
                      className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                    />
                    <span>Detect Duplicate Comments</span>
                  </label>

                  {settings.duplicateDetectionEnabled && (
                    <div className="ml-8 flex items-center gap-2">
                      <span className="text-sm text-gray-400">Within</span>
                      <input
                        type="number"
                        value={settings.duplicateDetectionMinutes}
                        onChange={(e) => updateSetting('duplicateDetectionMinutes', parseInt(e.target.value) || 5)}
                        min={1}
                        max={60}
                        className="w-16 bg-gray-600 text-white rounded px-2 py-1 text-sm border border-gray-500"
                      />
                      <span className="text-sm text-gray-400">minutes</span>
                    </div>
                  )}

                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={settings.rateLimitEnabled}
                      onChange={(e) => updateSetting('rateLimitEnabled', e.target.checked)}
                      className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                    />
                    <span>Rate Limiting</span>
                  </label>

                  {settings.rateLimitEnabled && (
                    <div className="ml-8 flex items-center gap-2">
                      <span className="text-sm text-gray-400">Max</span>
                      <input
                        type="number"
                        value={settings.rateLimitPerHour}
                        onChange={(e) => updateSetting('rateLimitPerHour', parseInt(e.target.value) || 10)}
                        min={1}
                        max={100}
                        className="w-16 bg-gray-600 text-white rounded px-2 py-1 text-sm border border-gray-500"
                      />
                      <span className="text-sm text-gray-400">comments per hour</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Visibility */}
              <div className="bg-gray-700/50 rounded-lg p-4 space-y-4">
                <h4 className="font-medium text-lg flex items-center gap-2">
                  <svg className="w-5 h-5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  Visibility
                </h4>

                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={settings.showHiddenPlaceholder}
                    onChange={(e) => updateSetting('showHiddenPlaceholder', e.target.checked)}
                    className="w-5 h-5 rounded bg-gray-600 border-gray-500 text-purple-600 focus:ring-purple-500"
                  />
                  <div>
                    <span>Show placeholder for hidden comments</span>
                    <p className="text-sm text-gray-400">Displays "[Comment under review]" instead of hiding completely</p>
                  </div>
                </label>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Safety Stats */}
      {safetyStats && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-purple-500">
            <p className="text-sm text-gray-400">Pending Review</p>
            <p className="text-2xl font-bold text-purple-400">{safetyStats.pendingModeration}</p>
            <p className="text-xs text-gray-500">Word filter</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border-l-4 border-red-500">
            <p className="text-sm text-gray-400">Hidden</p>
            <p className="text-2xl font-bold text-red-400">{safetyStats.hiddenComments}</p>
            <p className="text-xs text-gray-500">Auto-moderated</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">AI Pending</p>
            <p className="text-2xl font-bold text-yellow-400">{safetyStats.pending}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Safe</p>
            <p className="text-2xl font-bold text-green-400">{safetyStats.safe}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">AI Flagged</p>
            <p className="text-2xl font-bold text-amber-400">{safetyStats.flagged}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4">
            <p className="text-sm text-gray-400">Ollama</p>
            <p className={`text-lg font-bold ${safetyStats.ollamaHealthy ? 'text-green-400' : 'text-red-400'}`}>
              {safetyStats.ollamaHealthy ? 'Online' : 'Offline'}
            </p>
          </div>
        </div>
      )}

      {/* Comments List */}
      {comments.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">
            {filter === 'flagged'
              ? 'No flagged comments'
              : filter === 'pending'
              ? 'No comments pending review'
              : filter === 'hidden'
              ? 'No hidden comments'
              : 'No comments found'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {comments.map((comment) => (
            <div key={comment.id} className="bg-gray-800 rounded-lg p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    {getStatusBadge(comment)}
                    {comment.username && (
                      <span className="text-sm text-purple-400">@{comment.username}</span>
                    )}
                    <span className="text-sm text-gray-400">
                      Session: <code className="bg-gray-700 px-1 rounded">{truncateId(comment.sessionId)}</code>
                    </span>
                    <span className="text-sm text-gray-500">{formatDate(comment.createdAt)}</span>
                  </div>

                  {comment.mediaFilename && (
                    <p className="text-sm text-purple-400 mb-2">On: {comment.mediaFilename}</p>
                  )}

                  <p className="text-white bg-gray-700/50 rounded-lg p-3">{comment.content}</p>

                  {comment.safetyStatus === 'flagged' && comment.safetyCategories && (
                    <div className="mt-3 p-3 bg-amber-900/20 border border-amber-800/50 rounded-lg">
                      <p className="text-sm text-amber-400 font-medium">
                        Safety flags: {getCategoryNames(comment.safetyCategories)}
                      </p>
                      {comment.safetyReasoning && (
                        <div className="mt-2">
                          <button
                            onClick={() =>
                              setExpandedReasoning(expandedReasoning === comment.id ? null : comment.id)
                            }
                            className="text-xs text-gray-400 hover:text-gray-300 flex items-center gap-1"
                          >
                            <svg
                              className={`w-3 h-3 transition-transform ${
                                expandedReasoning === comment.id ? 'rotate-90' : ''
                              }`}
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                                clipRule="evenodd"
                              />
                            </svg>
                            View AI reasoning
                          </button>
                          {expandedReasoning === comment.id && (
                            <pre className="mt-2 p-2 bg-gray-900 rounded text-xs text-gray-400 whitespace-pre-wrap overflow-x-auto">
                              {comment.safetyReasoning}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {comment.isHidden && comment.hiddenAt && (
                    <p className="mt-2 text-sm text-orange-400">
                      Hidden at: {formatDate(comment.hiddenAt)}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {comment.isHidden && (
                    <button
                      onClick={() => handleUnhide(comment.id)}
                      disabled={actionLoading === comment.id}
                      className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                    >
                      Unhide
                    </button>
                  )}

                  {comment.safetyStatus === 'flagged' && !comment.isHidden && (
                    <button
                      onClick={() => handleMarkSafe(comment.id)}
                      disabled={actionLoading === comment.id}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm disabled:opacity-50"
                    >
                      Mark Safe
                    </button>
                  )}

                  {comment.safetyStatus === 'error' && (
                    <button
                      onClick={() => handleRecheck(comment.id)}
                      disabled={actionLoading === comment.id}
                      className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-sm disabled:opacity-50"
                    >
                      Recheck
                    </button>
                  )}

                  {comment.moderationStatus === 'pending' && !comment.isHidden && (
                    <>
                      <button
                        onClick={() => handleApprove(comment.id)}
                        disabled={actionLoading === comment.id}
                        className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReject(comment.id, false)}
                        disabled={actionLoading === comment.id}
                        className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => handleReject(comment.id, true)}
                    disabled={actionLoading === comment.id}
                    className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-sm disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
