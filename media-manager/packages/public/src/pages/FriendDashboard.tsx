import { useState, useEffect } from 'react';
import { Navigate, useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useFriends } from '../hooks/useFriends';
import { useSocialLinks } from '../hooks/useSocialLinks';
import { StatsCard } from '../components/dashboard/StatsCard';
import { StreakDisplay } from '../components/dashboard/StreakDisplay';
import { SocialLinksSection } from '../components/dashboard/SocialLinksSection';
import { VIDEO_BASE_URL } from '../utils/videoUrl';
import type { FriendProfile, GalleryImage, PlaylistSummary, FriendActivityItem, ReactionType, SocialLink } from '../types';

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function formatTimeAgo(dateStr: string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (hours < 24) return `${hours}h`;
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString();
}

function formatVideoTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const REACTION_EMOJIS: Record<ReactionType, string> = {
  finish: '💦',
  ass: '🍑',
  cock: '🍆',
  tits: '🍈',
  head: '👅',
  sexy: '🔥',
  kinky: '⛓️',
};

export function FriendDashboard() {
  const { friendId } = useParams<{ friendId: string }>();
  const navigate = useNavigate();
  const { user, isLoading: authLoading, isApproved } = useAuth();
  const { getFriendProfile, getFriendGallery, getFriendPlaylists, getFriendActivity, friends } = useFriends();
  const { getFriendLinks } = useSocialLinks();

  const [profile, setProfile] = useState<FriendProfile | null>(null);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [activity, setActivity] = useState<FriendActivityItem[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<GalleryImage | null>(null);

  // Find the friend from the friends list for online status
  const friend = friends.find(f => f.id === Number(friendId));

  useEffect(() => {
    if (!friendId) return;

    const loadFriendData = async () => {
      setLoading(true);
      setError(null);

      try {
        const [profileData, galleryData, playlistsData, activityData, socialLinksData] = await Promise.all([
          getFriendProfile(Number(friendId)),
          getFriendGallery(Number(friendId)),
          getFriendPlaylists(Number(friendId)),
          getFriendActivity(Number(friendId), 20),
          getFriendLinks(Number(friendId)),
        ]);

        if (!profileData) {
          setError('Could not load friend profile. You may not be friends with this user.');
          setLoading(false);
          return;
        }

        setProfile(profileData);
        setGallery(galleryData);
        setPlaylists(playlistsData);
        setActivity(activityData);
        setSocialLinks(socialLinksData);
      } catch (err) {
        setError('Failed to load friend data');
      } finally {
        setLoading(false);
      }
    };

    loadFriendData();
  }, [friendId, getFriendProfile, getFriendGallery, getFriendPlaylists, getFriendActivity, getFriendLinks]);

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

  if (!isApproved) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-white mb-2">Account Pending</h2>
          <p className="text-gray-400">Your account needs to be approved to view friend profiles.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error || 'Friend not found'}</p>
          <button
            onClick={() => navigate('/friends')}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg"
          >
            Back to Friends
          </button>
        </div>
      </div>
    );
  }

  const { stats } = profile;

  const handleMediaClick = (mediaId: number) => {
    navigate(`/?openVideo=${mediaId}`);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-black">
      <div className="max-w-6xl mx-auto p-6 space-y-6">
        {/* Header with Back Button */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
            title="Go back"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold text-white">{profile.user.username}'s Dashboard</h1>
              {friend?.isOnline && (
                <span className="flex items-center gap-1.5 px-2 py-1 bg-green-900/30 text-green-400 text-sm rounded-full">
                  <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                  Online
                </span>
              )}
              {friend?.isOnline && friend?.currentMediaId && (
                <button
                  onClick={() => navigate(`/?openVideo=${friend.currentMediaId}`)}
                  className="flex items-center gap-1.5 px-3 py-1 bg-purple-900/30 hover:bg-purple-800/40 text-purple-400 text-sm rounded-full transition-colors"
                  title={friend.currentMediaTitle || 'Watch together'}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <span className="max-w-[150px] truncate">
                    {friend.currentMediaTitle?.split(' - ').slice(0, 2).join(' - ') || 'Watching'}
                  </span>
                </button>
              )}
            </div>
            <p className="text-gray-400 mt-1">
              Member since {new Date(profile.user.createdAt).toLocaleDateString()}
            </p>
          </div>
          <StreakDisplay
            currentStreak={stats.currentDayStreak}
            longestStreak={stats.longestDayStreak}
          />
        </div>

        {/* Gallery Section */}
        {gallery.length > 0 && (
          <div className="bg-gradient-to-r from-purple-900/30 to-pink-900/30 rounded-xl p-6 border border-purple-700/50">
            <h2 className="text-xl font-bold text-white mb-4">Gallery</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {gallery.map(img => (
                <button
                  key={img.id}
                  onClick={() => setSelectedImage(img)}
                  className="relative aspect-square overflow-hidden rounded-lg group"
                >
                  <img
                    src={`${VIDEO_BASE_URL}/gallery/${friendId}/${img.filename}`}
                    alt=""
                    className="w-full h-full object-cover transition-transform group-hover:scale-110"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Social Links Section */}
        {socialLinks.length > 0 && (
          <SocialLinksSection links={socialLinks} />
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatsCard
            label="Watch Time"
            value={formatDuration(stats.totalWatchTimeSeconds)}
            subtitle={`${stats.totalVideosWatched} videos`}
            icon="🎬"
          />
          <StatsCard
            label="Finishes"
            value={stats.totalFinishes}
            subtitle="Times satisfied"
            icon="💦"
          />
          <StatsCard
            label="Upvotes"
            value={stats.totalUpvotesGiven}
            subtitle="Given"
            icon="❤️"
          />
          <StatsCard
            label="Comments"
            value={stats.totalCommentsMade}
            subtitle="Made"
            icon="💬"
          />
        </div>

        {/* Additional Stats Row */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-1">
              <span>🔥</span>
              <span className="text-sm text-gray-400">Streak</span>
            </div>
            <p className="text-2xl font-bold text-purple-400">{stats.currentDayStreak}d</p>
            <p className="text-xs text-gray-500">Best: {stats.longestDayStreak}d</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-1">
              <span>⏱️</span>
              <span className="text-sm text-gray-400">Longest Session</span>
            </div>
            <p className="text-2xl font-bold text-purple-400">{formatDuration(stats.longestSingleSession)}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-1">
              <span>📺</span>
              <span className="text-sm text-gray-400">Videos</span>
            </div>
            <p className="text-2xl font-bold text-purple-400">{stats.totalVideosWatched}</p>
          </div>
        </div>

        {/* Two Column Layout: Playlists + Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Public Playlists */}
          <div className="bg-gray-800 rounded-xl p-5 border border-gray-700">
            <h2 className="text-lg font-bold text-white mb-3">
              Playlists ({playlists.length})
            </h2>
            {playlists.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {playlists.map(playlist => (
                  <div
                    key={playlist.id}
                    className="p-3 bg-gray-700/50 rounded-lg hover:bg-gray-700 transition-colors"
                  >
                    <h3 className="text-white font-medium text-sm">{playlist.name}</h3>
                    <div className="flex items-center gap-2 text-xs text-gray-400 mt-1">
                      <span>{playlist.videoCount} videos</span>
                      {playlist.totalDurationSeconds && playlist.totalDurationSeconds > 0 && (
                        <>
                          <span>·</span>
                          <span>{formatDuration(playlist.totalDurationSeconds)}</span>
                        </>
                      )}
                    </div>
                    {playlist.description && (
                      <p className="text-xs text-gray-500 mt-1 line-clamp-1">{playlist.description}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No public playlists</p>
            )}
          </div>

          {/* Recent Activity */}
          <div className="bg-gray-800 rounded-xl p-5 border border-gray-700">
            <h2 className="text-lg font-bold text-white mb-3">Recent Activity</h2>
            {activity.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {activity.map((item, index) => {
                  return (
                    <div
                      key={`${item.type}-${item.id}-${index}`}
                      className="flex items-center gap-3 p-2 bg-gray-700/50 rounded-lg hover:bg-gray-700 transition-colors cursor-pointer"
                      onClick={() => handleMediaClick(item.mediaId)}
                    >
                      {/* Thumbnail */}
                      <div className="flex-shrink-0 w-14 h-9 rounded overflow-hidden bg-gray-600">
                        {item.mediaThumbnail && (
                          <img
                            src={`/api/public/media/${item.mediaId}/thumbnail`}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm">
                            {item.type === 'comment' && '💬'}
                            {item.type === 'upvote' && '❤️'}
                            {item.type === 'reaction' && item.reactionType && REACTION_EMOJIS[item.reactionType]}
                          </span>
                          <span className="text-xs text-gray-400 truncate">
                            {item.mediaFilename?.split(' - ').slice(0, 2).join(' - ') || 'Video'}
                          </span>
                        </div>
                        {item.type === 'comment' && item.content && (
                          <p className="text-xs text-gray-500 truncate">"{item.content}"</p>
                        )}
                        {item.type === 'reaction' && item.videoTimestamp !== undefined && (
                          <p className="text-xs text-gray-500">at {formatVideoTimestamp(item.videoTimestamp)}</p>
                        )}
                      </div>

                      {/* Time */}
                      <span className="flex-shrink-0 text-xs text-gray-600">
                        {formatTimeAgo(item.createdAt)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No recent activity</p>
            )}
          </div>
        </div>
      </div>

      {/* Image Lightbox */}
      {selectedImage && (
        <div
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedImage(null)}
        >
          <button
            onClick={() => setSelectedImage(null)}
            className="absolute top-4 right-4 p-2 text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <img
            src={`${VIDEO_BASE_URL}/gallery/${friendId}/${selectedImage.filename}`}
            alt=""
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
