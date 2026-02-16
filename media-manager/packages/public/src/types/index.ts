export type MediaCategory = 'compilations' | 'curated' | 'playback' | 'videos' | 'quickies';

// Continue Watching Types
export interface ContinueWatchingItem extends PublicMedia {
  watchTimeSeconds: number;
  progressPercent: number;
  remainingSeconds: number;
  lastWatched: string | null;
}

export interface ContinueWatchingResponse {
  data: ContinueWatchingItem[];
}

export interface PublicMedia {
  id: number;
  path: string;
  filename: string;
  category: MediaCategory;
  durationSeconds: number | null;
  quality: string | null;
  orientation: 'H' | 'V' | null;
  thumbnailPath: string | null;
  viewCount: number;
  upvoteCount: number;
  commentCount: number;
  finishCount: number;
  totalWatchTime: number;
  createdAt: string;
  userUpvoted?: boolean;
  // Locked video system
  isLocked: boolean;
  lockedAt: string | null;
  lockedBy: number | null;
  // Playlist ordering (for curated)
  position: number;
  // Tags
  tags?: { id: number; name: string; categoryId: number }[];
  // Performers
  performers?: { id: number; name: string; slug: string; profileImageUrl: string | null }[];
  // Quickies uploader info
  uploaderId?: number | null;
  uploaderUsername?: string | null;
  // Direct nginx URLs for efficient serving (bypasses API proxy)
  thumbnailUrl?: string | null;
  videoUrl?: string | null;
}

export type CommentSafetyStatus = 'pending' | 'safe' | 'flagged' | 'error';
export type CommentModerationStatus = 'pending' | 'approved' | 'rejected';

export interface Comment {
  id: number;
  mediaId: number;
  sessionId: string;
  content: string;
  createdAt: string;
  username?: string | null;
  isTrusted?: boolean | null;
  safetyStatus?: CommentSafetyStatus;
  safetyCategories?: string[] | null;
  // Moderation review status
  moderationStatus?: CommentModerationStatus | null;
  moderatedAt?: string | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface UpvoteResponse {
  upvoted: boolean;
  upvoteCount: number;
}

export interface ViewResponse {
  viewCount: number;
  isNewView: boolean;
}

// Achievement & Dashboard Types
export type AchievementRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  rarity: AchievementRarity;
  threshold: number;
  isUnlocked: boolean;
  unlockedAt?: string;
  progress: number;
  currentValue: number;
}

export interface UserStats {
  totalWatchTimeSeconds: number;
  totalVideosWatched: number;
  totalUpvotesGiven: number;
  totalCommentsMade: number;
  totalFinishes: number;
  currentDayStreak: number;
  longestDayStreak: number;
  longestSingleSession: number;
}

export interface DashboardData {
  stats: UserStats;
  recentAchievements: UnlockedAchievement[];
  achievementProgress: {
    unlocked: number;
    total: number;
    byCategory: Record<string, { unlocked: number; total: number }>;
  };
  achievements: Achievement[];
}

export interface UnlockedAchievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  rarity: AchievementRarity;
  unlockedAt: string;
}

export interface FinishResponse {
  success: boolean;
  totalFinishes: number;
  mediaFinishCount?: number;
  newAchievements: UnlockedAchievement[];
}

export interface AchievementsResponse {
  achievements: Achievement[];
  byCategory: Record<string, Achievement[]>;
  summary: {
    unlocked: number;
    total: number;
  };
}

// Chat Thread Types
export interface ChatThread {
  mediaId: number;
  mediaTitle: string;
  thumbnailPath: string | null;
  category: MediaCategory;
  userCommentCount: number;
  totalReplies: number;
  unreadCount: number;
  lastActivityAt: string;
}

export interface ChatThreadsResponse {
  threads: ChatThread[];
  totalUnread: number;
}

export interface ChatNotification {
  id: string;
  mediaId: number;
  mediaTitle: string;
  username: string;
  preview: string;
  timestamp: string;
  category: MediaCategory;
}

// Chat Bar Types
export interface ChatWindow {
  id: string;
  mediaId: number;
  media: PublicMedia;
  isExpanded: boolean;
  isPlaying: boolean;
  videoTime: number;
  unreadCount: number;
}

// Playlist Types
export interface PlaylistCreator {
  id: number;
  username: string;
  role: 'admin' | 'user';
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string | null;
  isPublic: boolean;
  videoCount: number;
  totalDurationSeconds: number;
  viewCount: number;
  thumbnailPath: string | null;
  createdAt: string;
  updatedAt: string | null;
  creator: PlaylistCreator | null;
  isFeatured: boolean;
  featuredPosition: number | null;
  isOwner: boolean;
}

export interface PlaylistDetail extends PlaylistSummary {
  shareToken: string | null;
  videos: PublicMedia[];
}

export interface CreatePlaylistRequest {
  name: string;
  description?: string;
  isPublic?: boolean;
}

export interface UpdatePlaylistRequest {
  name?: string;
  description?: string;
  isPublic?: boolean;
}

export interface AddToPlaylistRequest {
  mediaId: number;
}

export interface ReorderPlaylistVideosRequest {
  items: { mediaId: number; position: number }[];
}

export interface PlaylistsResponse {
  data: PlaylistSummary[];
  total: number;
}

export interface PlaylistDetailResponse extends PlaylistDetail {}

// Advertisement Types
export type AdType = 'make_account' | 'custom';
export type AdVisibility = 'everyone' | 'members_only' | 'non_members';

export interface PublicAd {
  id: number;
  type: AdType;
  variant: string | null;
  imagePath: string | null;
  linkUrl: string | null;
  title: string | null;
}

export interface AdsResponse {
  data: PublicAd[];
  settings: {
    enabled: boolean;
    frequency: number;
  };
}

// Union type for grid items (videos or ads)
export interface AdGridItem {
  itemType: 'ad';
  ad: PublicAd;
}

export interface MediaGridItem {
  itemType: 'media';
  media: PublicMedia;
}

export type GridItem = AdGridItem | MediaGridItem;

// ==========================================
// Video Reaction Types
// ==========================================

export type ReactionType = 'finish' | 'ass' | 'cock' | 'tits' | 'head' | 'sexy' | 'kinky';

export interface VideoReaction {
  id: number;
  mediaId: number;
  userId: number;
  username: string;
  reactionType: ReactionType;
  reactionEmoji: string;
  videoTimestamp: number;
  formattedTime: string;
  createdAt: string;
}

export interface AggregatedReaction {
  timestamp: number;
  reactions: {
    type: ReactionType;
    count: number;
    users: string[];
  }[];
}

export interface CreateReactionResponse {
  success: boolean;
  reaction: {
    id: number;
    reactionType: ReactionType;
    videoTimestamp: number;
    username: string;
    createdAt: string;
  };
  cooldownEndsAt: string;
}

export interface ReactionsResponse {
  reactions: AggregatedReaction[];
  rawCount: number;
  uniqueUsers: number;
}

export interface ReactionCooldown {
  reactionType: ReactionType;
  lastUsedAt: string;
  cooldownEndsAt: string;
  isActive: boolean;
  remainingSeconds: number;
}

export interface UserCooldownsResponse {
  cooldowns: ReactionCooldown[];
}

export interface ChatReactionsResponse {
  reactions: VideoReaction[];
}

// My Reactions (Dashboard) Types
export interface ReactionGroup {
  reactionType: ReactionType;
  count: number;
  latestAt: string | null;
}

export interface ReactionDetail {
  id: number;
  mediaId: number;
  mediaFilename: string;
  thumbnailPath: string | null;
  videoTimestamp: number;
  formattedTime: string;
  createdAt: string;
  durationSeconds: number | null;
}

export interface GroupedReactionsResponse {
  groups: ReactionGroup[];
  totalCount: number;
  daysIncluded: number;
}

export interface TypedReactionsResponse {
  reactions: ReactionDetail[];
  total: number;
  hasMore: boolean;
}

// ==========================================
// Quickie Generation Types
// ==========================================

export interface QuickieCooldownResponse {
  canGenerate: boolean;
  cooldownEndsAt?: string;
  remainingSeconds?: number;
  reason?: string;
}

export interface QuickieGenerateResponse {
  jobId: number;
  clipDuration: number;
  clipStart: number;
  clipEnd: number;
}

export interface QuickieGenerationProgress {
  stage: 'pending' | 'extracting' | 'saving' | 'completed' | 'failed';
  percent: number;
  message: string;
}

// ==========================================
// Friends & Social Types
// ==========================================

export type FriendshipStatus = 'none' | 'pending_sent' | 'pending_received' | 'accepted';

export interface Friend {
  id: number;
  username: string;
  friendsSince: string | null;
  memberSince: string | null;
  isOnline: boolean;
  currentMediaId: number | null;
  currentMediaTitle: string | null;
  lastActivityAt: string | null;
}

export interface FriendRequest {
  id: number;
  userId: number;
  username: string;
  createdAt: string;
  mutualFriendCount?: number;
}

export interface UserSearchResult {
  id: number;
  username: string;
  friendshipStatus: FriendshipStatus;
  mutualFriendCount?: number;
}

export interface BlockedUser {
  id: number;
  userId: number;
  username: string;
  createdAt: string;
}

export interface Poke {
  id: number;
  fromUserId: number;
  fromUsername: string;
  createdAt: string;
  isRead: boolean;
}

export interface FriendActivityEvent {
  type: 'friend_online' | 'friend_watching' | 'friend_offline' | 'poke_received' | 'friend_request' | 'watch_party_invite' | 'video_recommendation';
  friendId: number;
  friendUsername: string;
  mediaId?: number;
  mediaTitle?: string;
  timestamp: string;
  // Watch party invite specific fields
  inviteId?: number;
  partyId?: number;
  mediaThumbnail?: string | null;
  // Video recommendation specific fields
  recommendationId?: number;
  recommendationMessage?: string;
}

export interface OnlineFriend {
  id: number;
  username: string;
  isOnline: boolean;
  currentMediaId: number | null;
  currentMediaTitle: string | null;
  lastActivityAt: string | null;
  lastVideoChangeAt: string | null;
}

export interface FriendProfile {
  user: {
    id: number;
    username: string;
    createdAt: string;
  };
  stats: UserStats;
}

export interface GalleryImage {
  id: number;
  userId: number;
  filename: string;
  originalFilename: string | null;
  position: number;
  uploadedAt: string;
  url: string;
}

export interface FriendsResponse {
  data: Friend[];
}

export interface FriendRequestsResponse {
  data: FriendRequest[];
}

export interface UserSearchResponse {
  data: UserSearchResult[];
}

export interface BlockedUsersResponse {
  data: BlockedUser[];
}

export interface PokesResponse {
  data: Poke[];
}

export interface OnlineFriendsResponse {
  data: OnlineFriend[];
}

export interface GalleryResponse {
  data: GalleryImage[];
}

export interface FriendPlaylistsResponse {
  data: PlaylistSummary[];
}

// Social Links Types
export type SocialPlatform =
  | 'twitter'
  | 'instagram'
  | 'onlyfans'
  | 'fansly'
  | 'reddit'
  | 'discord'
  | 'tiktok'
  | 'youtube'
  | 'twitch'
  | 'snapchat'
  | 'linktree'
  | 'custom';

export interface SocialLink {
  id: number;
  userId: number;
  platform: SocialPlatform;
  url: string;
  displayName: string | null;
  position: number;
  createdAt: string;
}

export interface SocialLinksResponse {
  data: SocialLink[];
  isPublic: boolean;
}

export interface FriendSocialLinksResponse {
  data: SocialLink[];
}

export interface CreateSocialLinkRequest {
  platform: SocialPlatform;
  url: string;
  displayName?: string;
}

export interface UpdateSocialLinkRequest {
  platform?: SocialPlatform;
  url?: string;
  displayName?: string;
}

export interface CreateSocialLinkResponse {
  success: boolean;
  link: SocialLink;
}

export interface ReorderSocialLinksRequest {
  linkIds: number[];
}

export interface SocialLinksVisibilityRequest {
  isPublic: boolean;
}

export interface SocialLinksVisibilityResponse {
  success: boolean;
  isPublic: boolean;
}

// ==========================================
// Video Recommendation Types
// ==========================================

export interface VideoRecommendationMedia {
  id: number;
  filename: string;
  thumbnailPath: string | null;
  category: string;
  durationSeconds: number | null;
}

export interface VideoRecommendation {
  id: number;
  fromUserId: number;
  fromUsername: string;
  mediaId: number;
  message: string | null;
  isRead: boolean;
  createdAt: string;
  media: VideoRecommendationMedia | null;
}

export interface VideoRecommendationsResponse {
  data: VideoRecommendation[];
  unreadCount: number;
}

export interface VideoRecommendationCountResponse {
  unreadCount: number;
}

export interface SendVideoRecommendationRequest {
  friendId: number;
  mediaId: number;
  message?: string;
}

export interface SendVideoRecommendationResponse {
  success: boolean;
  recommendation: {
    id: number;
    fromUserId: number;
    toUserId: number;
    mediaId: number;
    message: string | null;
    isRead: boolean;
    createdAt: string;
  };
}

// Friend Activity / Interaction Types
export type FriendActivityType = 'comment' | 'reaction' | 'upvote';

export interface FriendActivityItem {
  type: FriendActivityType;
  id: number;
  mediaId: number;
  mediaFilename: string | null;
  mediaThumbnail: string | null;
  mediaCategory: string | null;
  createdAt: string | null;
  // Comment specific
  content?: string;
  // Reaction specific
  reactionType?: ReactionType;
  videoTimestamp?: number;
}

export interface FriendActivityResponse {
  data: FriendActivityItem[];
}

// ==========================================
// Tag Types
// ==========================================

export interface Tag {
  id: number;
  name: string;
  categoryId: number;
}

export interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tags: Tag[];
}

export interface TagsResponse {
  categories: TagCategory[];
}

export interface UserTagPreferencesResponse {
  tagIds: number[];
}

// ==========================================
// Watch Party Types
// ==========================================

export type WatchPartyStatus = 'waiting' | 'active' | 'paused' | 'ended';

export interface WatchPartyParticipant {
  id: number;
  userId: number;
  username: string;
  isConnected: boolean;
  joinedAt: string;
}

export interface WatchPartyChatMessage {
  id: number;
  userId: number;
  username: string;
  content: string;
  createdAt: string;
}

export interface WatchPartySession {
  id: number;
  hostId: number;
  mediaId: number;
  inviteCode: string;
  status: WatchPartyStatus;
  currentTime: number;
  isPlaying: boolean;
  maxParticipants: number;
  allowChat: boolean;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export interface WatchPartyDetail extends WatchPartySession {
  media: PublicMedia | null;
  host: {
    id: number;
    username: string;
  } | null;
  participants: WatchPartyParticipant[];
  participantCount: number;
  chatMessages: WatchPartyChatMessage[];
  isHost: boolean;
  isParticipant: boolean;
}

export interface WatchPartyListItem extends WatchPartySession {
  media: {
    id: number;
    filename: string;
    thumbnailPath: string | null;
  } | null;
  host: {
    id: number;
    username: string;
  } | null;
  participantCount: number;
  isHost: boolean;
}

export interface WatchPartiesResponse {
  data: WatchPartyListItem[];
  hosted: WatchPartyListItem[];
  joined: WatchPartyListItem[];
}

export interface CreateWatchPartyRequest {
  mediaId: number;
  maxParticipants?: number;
  allowChat?: boolean;
}

export interface CreateWatchPartyResponse {
  party: WatchPartyDetail;
  inviteUrl: string;
}

// Quick Start: Create party and invite friends in one call
export interface QuickStartWatchPartyRequest {
  mediaId: number;
  friendIds?: number[];
  maxParticipants?: number;
  allowChat?: boolean;
}

export interface QuickStartWatchPartyResponse {
  party: WatchPartyDetail;
  inviteUrl: string;
  invited: { userId: number; username: string }[];
  inviteErrors: { userId: number; reason: string }[];
}

export interface WatchPartySyncRequest {
  currentTime: number;
  isPlaying: boolean;
}

export interface WatchPartyChatRequest {
  content: string;
}

export type WatchPartyEventType =
  | 'playback_sync'
  | 'participant_joined'
  | 'participant_left'
  | 'participant_kicked'
  | 'chat_message'
  | 'party_ended'
  | 'party_started'
  | 'heartbeat'
  | 'reaction';

export interface WatchPartyPlaybackSyncData {
  currentTime: number;
  isPlaying: boolean;
  timestamp: string;
}

export interface WatchPartyParticipantEventData {
  userId: number;
  username: string;
  count: number;
}

export interface WatchPartyChatMessageData {
  id: number;
  userId: number;
  username: string;
  content: string;
  createdAt: string;
}

export interface WatchPartyReactionEventData {
  id: string;
  userId: number;
  username: string;
  emoji: string;
  reactionType: string;
  timestamp: string;
}

export interface WatchPartyEvent {
  type: WatchPartyEventType;
  data: WatchPartyPlaybackSyncData | WatchPartyParticipantEventData | WatchPartyChatMessageData | WatchPartyReactionEventData | Record<string, never>;
}

// Watch Party Invite Types
export interface WatchPartyInvite {
  id: number;
  partyId: number;
  fromUserId: number;
  fromUsername: string;
  mediaId?: number;
  mediaFilename?: string;
  mediaThumbnailPath?: string | null;
  participantCount: number;
  createdAt: string | null;
}

export interface WatchPartyInvitesResponse {
  data: WatchPartyInvite[];
}

export interface SendInviteRequest {
  friendIds: number[];
}

export interface SendInviteResponse {
  invited: { userId: number; username: string }[];
  errors: { userId: number; reason: string }[];
}

export interface AcceptInviteResponse {
  success: boolean;
  partyId: number;
}

export interface DeclineInviteResponse {
  success: boolean;
}

// ==========================================
// Notification Types
// ==========================================

export type NotificationType =
  | 'friend_request'
  | 'friend_request_accepted'
  | 'poke'
  | 'video_recommendation'
  | 'watch_party_invite'
  | 'achievement_unlocked'
  | 'comment_reply'
  | 'digest_completed'
  | 'digest_failed'
  | 'upload_approved'
  | 'upload_rejected'
  | 'system';

export interface NotificationMetadata {
  actorUsername?: string;
  mediaId?: number;
  mediaTitle?: string;
  mediaThumbnail?: string;
  achievementName?: string;
  achievementIcon?: string;
  achievementRarity?: AchievementRarity;
  partyId?: number;
  digestId?: number;
  uploadId?: number;
  message?: string;
  tagCount?: number;
  clipCount?: number;
  errorMessage?: string;
  [key: string]: unknown;
}

export interface Notification {
  id: number;
  userId: number;
  type: NotificationType;
  title: string;
  message: string | null;
  referenceType: string | null;
  referenceId: number | null;
  actorId: number | null;
  metadata: NotificationMetadata | null;
  isRead: boolean;
  actionUrl: string | null;
  groupKey: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPreferences {
  // Email toggles
  emailFriendRequest: boolean;
  emailFriendRequestAccepted: boolean;
  emailPoke: boolean;
  emailVideoRecommendation: boolean;
  emailWatchPartyInvite: boolean;
  emailAchievement: boolean;
  emailDigestComplete: boolean;
  emailDigestFailed: boolean;
  emailUploadApproved: boolean;
  emailUploadRejected: boolean;
  // In-app toggles
  inAppFriendRequest: boolean;
  inAppFriendRequestAccepted: boolean;
  inAppPoke: boolean;
  inAppVideoRecommendation: boolean;
  inAppWatchPartyInvite: boolean;
  inAppAchievement: boolean;
  inAppDigestComplete: boolean;
  inAppDigestFailed: boolean;
  inAppUploadApproved: boolean;
  inAppUploadRejected: boolean;
  inAppCommentReply: boolean;
  inAppSystem: boolean;
  // Quiet hours
  quietHoursEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface NotificationsResponse {
  data: Notification[];
  total: number;
  unreadCount: number;
  limit: number;
  offset: number;
}

export interface NotificationCountResponse {
  unreadCount: number;
}

export interface MarkReadResponse {
  success: boolean;
  unreadCount: number;
}

export interface MarkAllReadResponse {
  success: boolean;
  markedCount: number;
  unreadCount: number;
}

export interface NotificationPreferencesResponse extends NotificationPreferences {}

export interface UpdatePreferencesResponse {
  success: boolean;
  preferences: NotificationPreferences;
}

export interface NotificationEvent {
  type: 'notification';
  notification: Notification;
  unreadCount: number;
}

// ==========================================
// Privacy Settings Types
// ==========================================

export interface PrivacySettings {
  showOnlineStatus: boolean;
  showCurrentlyWatching: boolean;
  showInFriendActivity: boolean;
  anonymizePublicComments: boolean;
  hidePublicReactions: boolean;
  hidePublicFinishes: boolean;
  allowFriendRequests: boolean;
  closeFriendsOnlyWatching: boolean;
}

export interface CloseFriend {
  id: number;
  closeFriendId: number;
  addedAt: string;
  username: string;
}

export interface PrivacySettingsResponse {
  data: PrivacySettings;
}

export interface UpdatePrivacySettingsResponse {
  success: boolean;
  data: PrivacySettings;
}

export interface CloseFriendsResponse {
  data: CloseFriend[];
}
