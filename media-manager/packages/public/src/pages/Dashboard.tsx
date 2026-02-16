import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useDashboard, useRecentAchievements } from '../hooks/useDashboard';
import { useChatNotifications } from '../hooks/useChatNotifications';
import { useFriendActivity } from '../hooks/useFriendActivity';
import { useSocialLinks } from '../hooks/useSocialLinks';
import { StatsCard } from '../components/dashboard/StatsCard';
import { AchievementCard } from '../components/dashboard/AchievementCard';
import { StreakDisplay } from '../components/dashboard/StreakDisplay';
import { FinishButton } from '../components/dashboard/FinishButton';
import { AchievementToastContainer } from '../components/dashboard/AchievementToast';
import { ChatsPanel } from '../components/dashboard/ChatsPanel';
import { ReactionsPanel } from '../components/dashboard/ReactionsPanel';
import { ReactionDetailModal } from '../components/dashboard/ReactionDetailModal';
import { ChatNotificationToastContainer } from '../components/dashboard/ChatNotificationToast';
import { SocialLinksSection } from '../components/dashboard/SocialLinksSection';
import { SocialLinksModal } from '../components/SocialLinksModal';
import type { UnlockedAchievement, ReactionType } from '../types';

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatEventTime(timestamp: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString();
}

export function Dashboard() {
  const { user, isLoading: authLoading, isApproved } = useAuth();
  const { data, loading, error, refresh } = useDashboard();
  const { achievements: recentAchievements, acknowledge } = useRecentAchievements();
  const { notifications: chatNotifications, dismissNotification: dismissChatNotification } = useChatNotifications();
  const { onlineFriends, recentEvents, isConnected } = useFriendActivity();
  const {
    links: socialLinks,
    isPublic: socialLinksPublic,
    addLink,
    updateLink,
    deleteLink,
    moveLinkUp,
    moveLinkDown,
    setVisibility,
  } = useSocialLinks();
  const navigate = useNavigate();
  const [newAchievements, setNewAchievements] = useState<UnlockedAchievement[]>([]);
  const [showSocialLinksModal, setShowSocialLinksModal] = useState(false);

  // Reactions panel state
  const [selectedReactionType, setSelectedReactionType] = useState<ReactionType | null>(null);

  // Show toasts for recent unacknowledged achievements
  const allToastAchievements = [...newAchievements, ...recentAchievements];

  const handleDismissAchievement = (id: string) => {
    // Remove from local state
    setNewAchievements(prev => prev.filter(a => a.id !== id));
    // Acknowledge on server
    acknowledge(id);
  };

  const handleNewAchievements = (achievements: UnlockedAchievement[]) => {
    setNewAchievements(prev => [...achievements, ...prev]);
    refresh(); // Refresh dashboard data
  };

  // Handle selecting a reaction from the modal - navigate to All page with video
  const handleSelectReaction = (mediaId: number, timestamp: number) => {
    setSelectedReactionType(null); // Close the modal
    navigate(`/?openVideo=${mediaId}&t=${timestamp}`);
  };

  // Redirect if not logged in
  if (authLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error}</p>
          <button
            onClick={refresh}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { stats, achievements, achievementProgress } = data;

  // Group achievements by category for display
  const categorizedAchievements: Record<string, typeof achievements> = {};
  for (const ach of achievements) {
    // Determine category from achievement ID prefix
    let category = 'Special';
    if (ach.id.startsWith('WATCH_')) category = 'Watch Time';
    else if (ach.id.startsWith('FINISH_')) category = 'Satisfaction';
    else if (ach.id.startsWith('UPVOTE_')) category = 'Appreciation';
    else if (ach.id.startsWith('COMMENT_')) category = 'Community';
    else if (ach.id.startsWith('VIDEOS_')) category = 'Exploration';
    else if (ach.id.startsWith('STREAK_')) category = 'Dedication';
    else if (ach.id.startsWith('NIGHT_OWL_')) category = 'Timing';
    else if (ach.id.startsWith('EARLY_BIRD_')) category = 'Timing';
    else if (ach.id.startsWith('MARATHON_')) category = 'Endurance';

    if (!categorizedAchievements[category]) {
      categorizedAchievements[category] = [];
    }
    categorizedAchievements[category].push(ach);
  }

  return (
    <div className="flex-1 overflow-y-auto bg-black">
      <div className="max-w-6xl mx-auto p-6 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">My Dashboard</h1>
            <p className="text-gray-400 mt-1">
              Welcome back, <span className="text-purple-400">{user.username}</span>
            </p>
          </div>
          <div className="flex items-center gap-4">
            <StreakDisplay
              currentStreak={stats.currentDayStreak}
              longestStreak={stats.longestDayStreak}
            />
            <FinishButton onNewAchievements={handleNewAchievements} />
          </div>
        </div>

        {/* Social Links Section */}
        <SocialLinksSection
          links={socialLinks}
          isPublic={socialLinksPublic}
          onEdit={() => setShowSocialLinksModal(true)}
        />

        {/* Friend Activity Section */}
        {isApproved && (onlineFriends.length > 0 || recentEvents.length > 0) && (
          <div className="bg-gradient-to-r from-purple-900/30 to-pink-900/30 rounded-xl p-6 border border-purple-700/50">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-white">Friend Activity</h2>
                <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-gray-500'}`} title={isConnected ? 'Live updates connected' : 'Disconnected'} />
              </div>
              <button
                onClick={() => navigate('/friends')}
                className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
              >
                View all friends
              </button>
            </div>

            {/* Online Friends */}
            {onlineFriends.length > 0 && (
              <div className="mb-4">
                <h3 className="text-sm font-medium text-gray-400 mb-2">Friends Online Now</h3>
                <div className="flex flex-wrap gap-2">
                  {onlineFriends.map((friend) => (
                    <button
                      key={friend.id}
                      onClick={() => friend.currentMediaId ? navigate(`/?openVideo=${friend.currentMediaId}`) : navigate(`/friend/${friend.id}`)}
                      className="flex items-center gap-2 px-3 py-2 bg-gray-800/50 hover:bg-gray-700/50 rounded-lg transition-colors"
                    >
                      <span className="relative">
                        <span className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center text-sm text-white font-medium">
                          {friend.username.charAt(0).toUpperCase()}
                        </span>
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-gray-800" />
                      </span>
                      <div className="text-left">
                        <p className="text-sm text-white font-medium">{friend.username}</p>
                        {friend.currentMediaTitle ? (
                          <p className="text-xs text-purple-400 truncate max-w-[150px]">
                            Watching: {friend.currentMediaTitle}
                          </p>
                        ) : (
                          <p className="text-xs text-gray-500">Online</p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Events */}
            {recentEvents.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-gray-400 mb-2">Recent Activity</h3>
                <div className="space-y-2">
                  {recentEvents.slice(0, 5).map((event, index) => (
                    <div
                      key={`${event.friendId}-${event.timestamp}-${index}`}
                      className="flex items-center gap-3 text-sm"
                    >
                      <span className="w-6 h-6 rounded-full bg-gray-700 flex items-center justify-center text-xs text-white">
                        {event.friendUsername.charAt(0).toUpperCase()}
                      </span>
                      <span className="text-gray-300">
                        <span className="text-white font-medium">{event.friendUsername}</span>
                        {event.type === 'friend_online' && ' came online'}
                        {event.type === 'friend_offline' && ' went offline'}
                        {event.type === 'friend_watching' && (
                          <>
                            {' started watching '}
                            {event.mediaId ? (
                              <button
                                onClick={() => navigate(`/?openVideo=${event.mediaId}`)}
                                className="text-purple-400 hover:text-purple-300"
                              >
                                {event.mediaTitle || 'a video'}
                              </button>
                            ) : (
                              <span className="text-purple-400">{event.mediaTitle || 'a video'}</span>
                            )}
                          </>
                        )}
                        {event.type === 'poke_received' && ' poked you!'}
                        {event.type === 'friend_request' && ' sent you a friend request'}
                      </span>
                      <span className="text-xs text-gray-500 ml-auto">
                        {formatEventTime(event.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatsCard
            label="Watch Time"
            value={formatDuration(stats.totalWatchTimeSeconds)}
            subtitle={`${stats.totalVideosWatched} videos watched`}
            icon="🎬"
          />
          <StatsCard
            label="Finishes"
            value={stats.totalFinishes}
            subtitle="Times satisfied"
            icon="💦"
          />
          <StatsCard
            label="Upvotes Given"
            value={stats.totalUpvotesGiven}
            subtitle="Content appreciated"
            icon="❤️"
          />
          <StatsCard
            label="Comments"
            value={stats.totalCommentsMade}
            subtitle="Thoughts shared"
            icon="💬"
          />
        </div>

        {/* Chats Panel */}
        <ChatsPanel />

        {/* Reactions Panel */}
        <ReactionsPanel onSelectReactionType={setSelectedReactionType} />

        {/* Achievement Progress Summary */}
        <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white">Achievements</h2>
            <span className="text-purple-400 font-medium">
              {achievementProgress.unlocked} / {achievementProgress.total} unlocked
            </span>
          </div>
          <div className="bg-gray-700 rounded-full h-3 overflow-hidden">
            <div
              className="bg-gradient-to-r from-purple-600 to-pink-500 h-3 rounded-full transition-all duration-500"
              style={{ width: `${(achievementProgress.unlocked / achievementProgress.total) * 100}%` }}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.entries(achievementProgress.byCategory).map(([category, { unlocked, total }]) => (
              <span
                key={category}
                className="px-3 py-1 bg-gray-700 rounded-full text-sm text-gray-300"
              >
                {category}: {unlocked}/{total}
              </span>
            ))}
          </div>
        </div>

        {/* Recently Unlocked */}
        {data.recentAchievements.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-white">Recently Unlocked</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.recentAchievements.map(ach => {
                const fullAch = achievements.find(a => a.id === ach.id);
                if (!fullAch) return null;
                return (
                  <AchievementCard
                    key={ach.id}
                    achievement={fullAch}
                    showProgress={false}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* All Achievements by Category */}
        {Object.entries(categorizedAchievements).map(([category, achs]) => (
          <div key={category} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">{category}</h2>
              <span className="text-sm text-gray-400">
                {achs.filter(a => a.isUnlocked).length} / {achs.length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {achs.map(ach => (
                <AchievementCard key={ach.id} achievement={ach} />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Achievement Toasts */}
      <AchievementToastContainer
        achievements={allToastAchievements}
        onDismiss={handleDismissAchievement}
      />

      {/* Chat Notification Toasts */}
      <ChatNotificationToastContainer
        notifications={chatNotifications}
        onDismiss={dismissChatNotification}
      />

      {/* Reaction Detail Modal */}
      <ReactionDetailModal
        isOpen={selectedReactionType !== null}
        reactionType={selectedReactionType}
        onClose={() => setSelectedReactionType(null)}
        onSelectReaction={handleSelectReaction}
      />

      {/* Social Links Modal */}
      <SocialLinksModal
        isOpen={showSocialLinksModal}
        onClose={() => setShowSocialLinksModal(false)}
        links={socialLinks}
        isPublic={socialLinksPublic}
        onAddLink={addLink}
        onUpdateLink={updateLink}
        onDeleteLink={deleteLink}
        onMoveLinkUp={moveLinkUp}
        onMoveLinkDown={moveLinkDown}
        onSetVisibility={setVisibility}
      />
    </div>
  );
}
