import { useState, useEffect } from 'react';
import type { NotificationPreferences } from '../../types';
import { API_BASE } from '../../config/api';

function getToken(): string | null {
  return localStorage.getItem('accessToken');
}

interface NotificationToggle {
  key: keyof NotificationPreferences;
  label: string;
  description: string;
}

const EMAIL_TOGGLES: NotificationToggle[] = [
  {
    key: 'emailFriendRequest',
    label: 'Friend Requests',
    description: 'When someone sends you a friend request',
  },
  {
    key: 'emailFriendRequestAccepted',
    label: 'Accepted Requests',
    description: 'When your friend request is accepted',
  },
  {
    key: 'emailPoke',
    label: 'Pokes',
    description: 'When a friend pokes you',
  },
  {
    key: 'emailVideoRecommendation',
    label: 'Video Recommendations',
    description: 'When a friend shares a video with you',
  },
  {
    key: 'emailWatchPartyInvite',
    label: 'Watch Party Invites',
    description: 'When you\'re invited to watch together',
  },
  {
    key: 'emailAchievement',
    label: 'Achievements',
    description: 'When you unlock an achievement',
  },
  {
    key: 'emailDigestComplete',
    label: 'Digest Complete',
    description: 'When a video digest finishes processing',
  },
  {
    key: 'emailUploadApproved',
    label: 'Upload Approved',
    description: 'When your upload is approved',
  },
  {
    key: 'emailUploadRejected',
    label: 'Upload Rejected',
    description: 'When your upload is rejected',
  },
];

const INAPP_TOGGLES: NotificationToggle[] = [
  {
    key: 'inAppFriendRequest',
    label: 'Friend Requests',
    description: 'When someone sends you a friend request',
  },
  {
    key: 'inAppFriendRequestAccepted',
    label: 'Accepted Requests',
    description: 'When your friend request is accepted',
  },
  {
    key: 'inAppPoke',
    label: 'Pokes',
    description: 'When a friend pokes you',
  },
  {
    key: 'inAppVideoRecommendation',
    label: 'Video Recommendations',
    description: 'When a friend shares a video with you',
  },
  {
    key: 'inAppWatchPartyInvite',
    label: 'Watch Party Invites',
    description: 'When you\'re invited to watch together',
  },
  {
    key: 'inAppAchievement',
    label: 'Achievements',
    description: 'When you unlock an achievement',
  },
  {
    key: 'inAppCommentReply',
    label: 'Comment Replies',
    description: 'When someone replies to your comment',
  },
  {
    key: 'inAppSystem',
    label: 'System Notifications',
    description: 'Important system announcements',
  },
];

export function NotificationSettings() {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Fetch preferences
  useEffect(() => {
    async function fetchPreferences() {
      const token = getToken();
      if (!token) return;

      setIsLoading(true);
      try {
        const response = await fetch(`${API_BASE}/api/notifications/preferences`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) throw new Error('Failed to load preferences');

        const data = await response.json();
        setPreferences(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load');
      } finally {
        setIsLoading(false);
      }
    }

    fetchPreferences();
  }, []);

  const updatePreference = async (key: keyof NotificationPreferences, value: boolean | string | null) => {
    const token = getToken();
    if (!token || !preferences) return;

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await fetch(`${API_BASE}/api/notifications/preferences`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ [key]: value }),
      });

      if (!response.ok) throw new Error('Failed to update');

      const data = await response.json();
      setPreferences(data.preferences);
      setSuccessMessage('Preferences saved');
      setTimeout(() => setSuccessMessage(null), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = (key: keyof NotificationPreferences) => {
    if (!preferences) return;
    const currentValue = preferences[key];
    if (typeof currentValue === 'boolean') {
      updatePreference(key, !currentValue);
      // Optimistically update local state
      setPreferences(prev => prev ? { ...prev, [key]: !currentValue } : null);
    }
  };

  const handleQuietHoursToggle = () => {
    if (!preferences) return;
    updatePreference('quietHoursEnabled', !preferences.quietHoursEnabled);
    setPreferences(prev => prev ? { ...prev, quietHoursEnabled: !prev.quietHoursEnabled } : null);
  };

  const handleQuietHoursChange = (field: 'quietHoursStart' | 'quietHoursEnd', value: string) => {
    updatePreference(field, value || null);
    setPreferences(prev => prev ? { ...prev, [field]: value || null } : null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (!preferences) {
    return (
      <div className="text-center py-12 text-gray-500">
        <p>Failed to load notification preferences</p>
        {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Status messages */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/50 rounded-lg px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}
      {successMessage && (
        <div className="bg-green-500/10 border border-green-500/50 rounded-lg px-4 py-3 text-sm text-green-400">
          {successMessage}
        </div>
      )}

      {/* Email Notifications */}
      <section>
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          Email Notifications
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Choose which notifications you want to receive via email.
        </p>
        <div className="space-y-3">
          {EMAIL_TOGGLES.map(toggle => (
            <ToggleRow
              key={toggle.key}
              label={toggle.label}
              description={toggle.description}
              checked={preferences[toggle.key] as boolean}
              onChange={() => handleToggle(toggle.key)}
              disabled={isSaving}
            />
          ))}
        </div>
      </section>

      {/* In-App Notifications */}
      <section>
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          In-App Notifications
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Choose which notifications appear in your notification bell.
        </p>
        <div className="space-y-3">
          {INAPP_TOGGLES.map(toggle => (
            <ToggleRow
              key={toggle.key}
              label={toggle.label}
              description={toggle.description}
              checked={preferences[toggle.key] as boolean}
              onChange={() => handleToggle(toggle.key)}
              disabled={isSaving}
            />
          ))}
        </div>
      </section>

      {/* Quiet Hours */}
      <section>
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
          </svg>
          Quiet Hours
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Pause email notifications during specific hours.
        </p>
        <div className="space-y-4">
          <ToggleRow
            label="Enable Quiet Hours"
            description="No email notifications during the specified time"
            checked={preferences.quietHoursEnabled}
            onChange={handleQuietHoursToggle}
            disabled={isSaving}
          />

          {preferences.quietHoursEnabled && (
            <div className="ml-4 flex items-center gap-4">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Start</label>
                <input
                  type="time"
                  value={preferences.quietHoursStart || '22:00'}
                  onChange={(e) => handleQuietHoursChange('quietHoursStart', e.target.value)}
                  className="bg-gray-700 border border-gray-600 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  disabled={isSaving}
                />
              </div>
              <span className="text-gray-500 mt-5">to</span>
              <div>
                <label className="block text-xs text-gray-500 mb-1">End</label>
                <input
                  type="time"
                  value={preferences.quietHoursEnd || '08:00'}
                  onChange={(e) => handleQuietHoursChange('quietHoursEnd', e.target.value)}
                  className="bg-gray-700 border border-gray-600 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  disabled={isSaving}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}

function ToggleRow({ label, description, checked, onChange, disabled }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between py-2">
      <div className="flex-1 min-w-0 pr-4">
        <p className="text-sm text-white">{label}</p>
        <p className="text-xs text-gray-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        disabled={disabled}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 focus:ring-offset-gray-900 disabled:opacity-50 ${
          checked ? 'bg-purple-600' : 'bg-gray-600'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
