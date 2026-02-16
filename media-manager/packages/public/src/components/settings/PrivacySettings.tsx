import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useFriends } from '../../hooks/useFriends';
import { usePrivacySettings } from '../../hooks/usePrivacySettings';
import type { PrivacySettings } from '../../types';

interface ToggleSwitchProps {
  enabled: boolean;
  onChange: () => void;
  disabled?: boolean;
}

function ToggleSwitch({ enabled, onChange, disabled }: ToggleSwitchProps) {
  return (
    <button
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
        enabled ? 'bg-purple-600' : 'bg-gray-600'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          enabled ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

interface SettingRowProps {
  title: string;
  description: string;
  enabled: boolean;
  onChange: () => void;
  disabled?: boolean;
}

function SettingRow({ title, description, enabled, onChange, disabled }: SettingRowProps) {
  return (
    <div className="flex items-center justify-between p-4 bg-gray-800 rounded-lg">
      <div className="pr-4">
        <h4 className="font-medium text-white">{title}</h4>
        <p className="text-sm text-gray-400 mt-1">{description}</p>
      </div>
      <ToggleSwitch enabled={enabled} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export function PrivacySettings() {
  const { user } = useAuth();
  const { blockedUsers, unblockUser, isLoading: isLoadingBlocked, friends } = useFriends();
  const {
    settings,
    isLoading: isLoadingSettings,
    updateSettings,
    closeFriends,
    isLoadingCloseFriends,
    addCloseFriend,
    removeCloseFriend,
    isCloseFriend,
  } = usePrivacySettings();

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const handleToggle = async (key: keyof PrivacySettings, currentValue: boolean) => {
    if (!settings || isSaving) return;

    setIsSaving(true);
    setSaveError(null);

    try {
      await updateSettings({ [key]: !currentValue });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCloseFriend = async (friendId: number) => {
    const success = await addCloseFriend(friendId);
    if (!success) {
      setSaveError('Failed to add close friend');
    }
  };

  const handleRemoveCloseFriend = async (friendId: number) => {
    const success = await removeCloseFriend(friendId);
    if (!success) {
      setSaveError('Failed to remove close friend');
    }
  };

  if (!user) {
    return (
      <div className="p-6 bg-gray-800 rounded-lg text-center">
        <svg className="w-12 h-12 text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
        <p className="text-gray-400">Sign in to manage privacy settings.</p>
      </div>
    );
  }

  if (isLoadingSettings && !settings) {
    return (
      <div className="flex justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-white mb-4">Privacy Settings</h3>
        <p className="text-sm text-gray-400 mb-6">
          Control who can see your activity and interact with you. Changes are saved automatically.
        </p>
        {saveError && (
          <div className="mb-4 p-3 bg-red-900/50 text-red-200 text-sm rounded-lg">
            {saveError}
          </div>
        )}
      </div>

      {/* Online Status Section */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-300 uppercase tracking-wider">Online Status</h4>

        <SettingRow
          title="Show Online Status"
          description="Let friends see when you're online."
          enabled={settings?.showOnlineStatus ?? true}
          onChange={() => handleToggle('showOnlineStatus', settings?.showOnlineStatus ?? true)}
          disabled={isSaving}
        />

        <SettingRow
          title="Show Currently Watching"
          description="Let friends see what video you're currently watching."
          enabled={settings?.showCurrentlyWatching ?? true}
          onChange={() => handleToggle('showCurrentlyWatching', settings?.showCurrentlyWatching ?? true)}
          disabled={isSaving}
        />

        <SettingRow
          title="Close Friends Only (Watching)"
          description="Only close friends can see what you're watching."
          enabled={settings?.closeFriendsOnlyWatching ?? false}
          onChange={() => handleToggle('closeFriendsOnlyWatching', settings?.closeFriendsOnlyWatching ?? false)}
          disabled={isSaving || !settings?.showCurrentlyWatching}
        />
      </div>

      {/* Activity Visibility Section */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-300 uppercase tracking-wider">Activity Visibility</h4>

        <SettingRow
          title="Show in Friend Activity"
          description="Appear in your friends' activity feeds."
          enabled={settings?.showInFriendActivity ?? true}
          onChange={() => handleToggle('showInFriendActivity', settings?.showInFriendActivity ?? true)}
          disabled={isSaving}
        />

        <SettingRow
          title="Anonymize Public Comments"
          description="Your comments appear as 'Anonymous' in the public activity feed."
          enabled={settings?.anonymizePublicComments ?? false}
          onChange={() => handleToggle('anonymizePublicComments', settings?.anonymizePublicComments ?? false)}
          disabled={isSaving}
        />

        <SettingRow
          title="Hide Public Reactions"
          description="Don't show your reactions in the public activity feed."
          enabled={settings?.hidePublicReactions ?? false}
          onChange={() => handleToggle('hidePublicReactions', settings?.hidePublicReactions ?? false)}
          disabled={isSaving}
        />

        <SettingRow
          title="Hide Public Finishes"
          description="Don't show when you finish videos in the public activity feed."
          enabled={settings?.hidePublicFinishes ?? false}
          onChange={() => handleToggle('hidePublicFinishes', settings?.hidePublicFinishes ?? false)}
          disabled={isSaving}
        />
      </div>

      {/* Friend Requests Section */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-300 uppercase tracking-wider">Friend Requests</h4>

        <SettingRow
          title="Allow Friend Requests"
          description="Let other users send you friend requests."
          enabled={settings?.allowFriendRequests ?? true}
          onChange={() => handleToggle('allowFriendRequests', settings?.allowFriendRequests ?? true)}
          disabled={isSaving}
        />
      </div>

      {/* Close Friends Section */}
      <div className="p-4 bg-gray-800 rounded-lg">
        <h4 className="font-medium text-white mb-2">Close Friends</h4>
        <p className="text-sm text-gray-400 mb-4">
          Close friends can see what you're watching even when "Close Friends Only" is enabled.
        </p>

        {isLoadingCloseFriends ? (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Current close friends */}
            {closeFriends.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-gray-500 uppercase tracking-wider">Current Close Friends</p>
                {closeFriends.map(cf => (
                  <div
                    key={cf.id}
                    className="flex items-center justify-between p-3 bg-gray-700 rounded-lg"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-yellow-400">*</span>
                      <p className="text-white font-medium">{cf.username}</p>
                    </div>
                    <button
                      onClick={() => handleRemoveCloseFriend(cf.closeFriendId)}
                      className="px-3 py-1 text-sm bg-gray-600 hover:bg-gray-500 text-white rounded transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Friends who can be added as close friends */}
            {friends && friends.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-gray-500 uppercase tracking-wider">Add Close Friends</p>
                {friends
                  .filter(f => !isCloseFriend(f.id))
                  .map(friend => (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg"
                    >
                      <p className="text-white">{friend.username}</p>
                      <button
                        onClick={() => handleAddCloseFriend(friend.id)}
                        className="px-3 py-1 text-sm bg-purple-600 hover:bg-purple-500 text-white rounded transition-colors"
                      >
                        Add
                      </button>
                    </div>
                  ))}
                {friends.filter(f => !isCloseFriend(f.id)).length === 0 && closeFriends.length > 0 && (
                  <p className="text-center py-2 text-gray-500 text-sm">
                    All your friends are close friends
                  </p>
                )}
              </div>
            )}

            {(!friends || friends.length === 0) && closeFriends.length === 0 && (
              <p className="text-center py-4 text-gray-500">
                Add friends first to manage close friends
              </p>
            )}
          </div>
        )}
      </div>

      {/* Blocked Users */}
      <div className="p-4 bg-gray-800 rounded-lg">
        <h4 className="font-medium text-white mb-3">Blocked Users</h4>
        <p className="text-sm text-gray-400 mb-4">
          Blocked users cannot see your activity, send you friend requests, or interact with you.
        </p>

        {isLoadingBlocked ? (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
          </div>
        ) : blockedUsers.length === 0 ? (
          <p className="text-center py-4 text-gray-500">No blocked users</p>
        ) : (
          <div className="space-y-2">
            {blockedUsers.map(blocked => (
              <div
                key={blocked.id}
                className="flex items-center justify-between p-3 bg-gray-700 rounded-lg"
              >
                <div>
                  <p className="text-white font-medium">{blocked.username}</p>
                  <p className="text-xs text-gray-400">
                    Blocked {formatDate(blocked.createdAt)}
                  </p>
                </div>
                <button
                  onClick={() => unblockUser(blocked.userId)}
                  className="px-3 py-1 text-sm bg-gray-600 hover:bg-gray-500 text-white rounded transition-colors"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
