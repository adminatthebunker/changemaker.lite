import { useState, useEffect, useRef } from 'react';
import {
  Spin,
  Empty,
  Pagination,
  Grid,
} from 'antd';
import axios from 'axios';
import PublicVideoCard from '@/components/media/PublicVideoCard';
import ExpandedVideoCard from '@/components/media/ExpandedVideoCard';
import GalleryAdCard from '@/components/media/GalleryAdCard';
import FeaturedPlaylistCarousel from '@/components/media/FeaturedPlaylistCarousel';
import { mediaPublicApi } from '@/lib/media-public-api';
import { useParams, useSearchParams } from 'react-router-dom';
import { ExpandedVideoProvider, useExpandedVideo } from '@/contexts/ExpandedVideoContext';
import { mergeAdsIntoGrid, type GridItem } from '@/utils/galleryAdMerge';
import type { GalleryAd } from '@/types/gallery-ads';

const { useBreakpoint } = Grid;

interface Video {
  id: number;
  filename: string;
  title: string | null;
  category: string | null;
  durationSeconds: number | null;
  quality: string | null;
  orientation: string | null;
  thumbnailPath: string | null;
  viewCount: number;
  upvoteCount: number;
  commentCount: number;
  isLocked: boolean;
  createdAt: string;
}

interface PaginationInfo {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

function MediaGalleryContent() {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const { category: urlCategory } = useParams<{ category?: string }>();
  const [searchParams] = useSearchParams();
  const { state: expandedState, expandVideo } = useExpandedVideo();

  // Read search/sort from URL params (set by MediaBottomNav)
  const search = searchParams.get('search') || '';
  const sort = (searchParams.get('sort') as 'recent' | 'popular' | 'most_viewed') || 'recent';

  const [videos, setVideos] = useState<Video[]>([]);
  const [ads, setAds] = useState<GalleryAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState<PaginationInfo>({
    total: 0,
    limit: 24,
    offset: 0,
    hasMore: false,
  });
  const [currentPage, setCurrentPage] = useState(1);

  // Fetch videos
  const fetchVideos = async () => {
    try {
      setLoading(true);
      const offset = (currentPage - 1) * pagination.limit;

      const params: any = {
        limit: pagination.limit,
        offset,
        sort,
      };

      if (urlCategory) {
        params.category = urlCategory;
      }

      if (search) {
        params.search = search;
      }

      const response = await mediaPublicApi.get('/public', { params });

      setVideos(response.data.videos);
      setPagination(response.data.pagination);
    } catch (error) {
      console.error('Failed to fetch videos:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch ads (from Express API, non-critical)
  const fetchAds = async () => {
    try {
      const { data } = await axios.get<GalleryAd[]>('/api/gallery-ads', {
        params: { page: currentPage },
      });
      setAds(data);
    } catch {
      // Silent fail — ads are supplementary
    }
  };

  // Fetch on filter changes (search/sort come from URL params via MediaBottomNav)
  useEffect(() => {
    setCurrentPage(1);
  }, [search, sort]);

  useEffect(() => {
    fetchVideos();
    fetchAds();
  }, [urlCategory, search, sort, currentPage]);

  // Handle URL ?expanded=123 parameter on initial load only
  // (e.g., shared link or page refresh — not triggered by collapse)
  const hasRestoredRef = useRef(false);
  useEffect(() => {
    if (hasRestoredRef.current) return;
    const expandedId = searchParams.get('expanded');
    if (expandedId && videos.length > 0) {
      const videoId = parseInt(expandedId, 10);
      const video = videos.find(v => v.id === videoId);
      if (video) {
        hasRestoredRef.current = true;
        expandVideo(videoId, video);
      }
    }
  }, [videos]); // Only re-check when videos load

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Merge ads into video grid
  const gridItems = mergeAdsIntoGrid(videos, ads);

  return (
    <div>
      {/* Featured Playlists Carousel — only on main gallery page */}
      {!urlCategory && !search && <FeaturedPlaylistCarousel />}

      {/* Loading State */}
      {loading && (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin size="large" />
        </div>
      )}

      {/* Empty State */}
      {!loading && videos.length === 0 && (
        <Empty
          description={
            search
              ? `No videos found for "${search}"`
              : 'No videos available'
          }
          style={{ padding: 60 }}
        />
      )}

      {/* Video Grid (with ads interleaved) */}
      {!loading && videos.length > 0 && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile
                ? '1fr'
                : 'repeat(auto-fill, minmax(280px, 1fr))',
              gridAutoFlow: 'dense',
              gap: 16,
            }}
          >
            {gridItems.map((item: GridItem<Video>) =>
              item.type === 'ad' ? (
                <GalleryAdCard key={`ad-${item.data.id}`} ad={item.data} />
              ) : expandedState.videoId === item.data.id ? (
                <ExpandedVideoCard key={`expanded-${item.data.id}`} video={item.data} />
              ) : (
                <PublicVideoCard key={item.data.id} video={item.data} />
              )
            )}
          </div>

          {/* Pagination — still based on video count only */}
          {pagination.total > pagination.limit && (
            <div style={{ marginTop: 32, textAlign: 'center' }}>
              <Pagination
                current={currentPage}
                pageSize={pagination.limit}
                total={pagination.total}
                onChange={handlePageChange}
                showSizeChanger={false}
                showTotal={(total) => `Total ${total} videos`}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function MediaGalleryPage() {
  return (
    <ExpandedVideoProvider>
      <MediaGalleryContent />
    </ExpandedVideoProvider>
  );
}
