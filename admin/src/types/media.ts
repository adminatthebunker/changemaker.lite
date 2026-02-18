// Video interfaces
export interface Video {
  id: number;
  title: string;
  filename: string;
  duration: number;
  fileSize: number;
  width: number;
  height: number;
  orientation: 'H' | 'V';
  producer?: string;
  creator?: string;
  tags?: string[] | null;
  category?: string | null;
  quality?: string | null;
  position?: number | null;
  thumbnailUrl?: string;
  publicDirectories: string[];
  isInDigest: boolean;
  createdAt: string;
  updatedAt: string;
  // Analytics fields
  viewCount?: number;
  uniqueViewers?: number;
  totalWatchTimeSeconds?: number;
  averageWatchTimeSeconds?: number;
  completionRate?: number;
  finishCount?: number;
  // Scheduling fields
  scheduledPublishAt?: string | null;
  scheduledUnpublishAt?: string | null;
  isPublished?: boolean;
  publishedAt?: string | null;
  isShort?: boolean;
  accessLevel?: 'free' | 'member' | 'premium';
}

// Video Analytics interfaces
export interface VideoAnalytics {
  overview: {
    totalViews: number;
    uniqueViewers: number;
    averageWatchTime: number;
    completionRate: number;
    totalWatchTime: number;
  };
  viewsOverTime: Array<{ date: string; count: number }>;
  topReferrers: Array<{ referer: string; count: number }>;
  registeredViewers: Array<{
    userId: string;
    userName: string | null;
    userEmail: string;
    watchTime: number;
    completed: boolean;
    viewedAt: string;
  }>;
}

export interface PreviewLinkResponse {
  previewUrl: string;
  expiresAt: string;
  expiryHours: number;
}

export interface TopVideosResponse {
  metric: 'views' | 'watchTime';
  videos: Array<{
    id: number;
    title: string | null;
    value: number;
  }>;
}

export interface AnalyticsOverviewResponse {
  totalVideos: number;
  totalViews: number;
  totalWatchTimeSeconds: number;
  averageCompletionRate: number;
}

export interface VideosListResponse {
  videos: Video[];
  total: number;
  limit: number;
  offset: number;
}

export interface VideosListParams {
  search?: string;
  orientation?: 'H' | 'V';
  producers?: string[];
  directoryType?: string;
  subdirectories?: string;
  offset?: number;
  limit?: number;
  isShort?: boolean;
}

// Public media interfaces
export interface SharedMedia {
  id: number;
  videoId: number;
  category: 'videos' | 'curated' | 'compilations' | 'playback' | 'highlights';
  isLocked: boolean;
  position: number;
  video: Video;
  createdAt: string;
}

export interface SharedMediaListResponse {
  data: SharedMedia[];
  total: number;
  offset: number;
  limit: number;
}

export interface SharedMediaListParams {
  search?: string;
  category?: string;
  isLocked?: boolean;
  sort?: 'recent' | 'popular' | 'most_viewed';
  offset?: number;
  limit?: number;
}

// Job interfaces
export interface Job {
  id: number;
  type: string;
  status: 'pending' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  log: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  queuePosition?: number | null;
  waitingReason?: string | null;
}

export interface JobsListResponse {
  jobs: Job[];
  total: number;
}

// Directory types
export interface DirectoryType {
  type: string;
  count: number;
  subdirectories?: string[];
}

// Playlist interfaces
export interface PlaylistCreator {
  id: string;
  name: string | null;
  email: string;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string | null;
  isPublic: boolean;
  shareToken?: string | null;
  videoCount: number;
  totalDurationSeconds: number;
  viewCount: number;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string | null;
  creator: PlaylistCreator;
  isFeatured: boolean;
  featuredPosition: number | null;
  isOwner: boolean;
}

export interface PlaylistVideoItem {
  id: number;
  mediaId: number;
  position: number;
  addedAt: string;
  video: {
    id: number;
    title: string | null;
    filename: string;
    durationSeconds: number | null;
    quality: string | null;
    orientation: string | null;
    thumbnailUrl: string | null;
    viewCount: number;
    isLocked: boolean;
    createdAt: string;
  };
}

export interface PlaylistDetail extends PlaylistSummary {
  videos: PlaylistVideoItem[];
}

export interface PlaylistsListResponse {
  data: PlaylistSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreatePlaylistBody {
  name: string;
  description?: string;
  isPublic?: boolean;
}

export interface UpdatePlaylistBody {
  name?: string;
  description?: string;
  isPublic?: boolean;
}

export interface ReorderPlaylistVideosBody {
  items: Array<{ mediaId: number; position: number }>;
}
