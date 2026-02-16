import { useState, useEffect } from 'react';
import {
  Row,
  Col,
  Input,
  Select,
  Spin,
  Empty,
  Pagination,
  theme,
  Grid,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import PublicVideoCard from '@/components/media/PublicVideoCard';
import ExpandedVideoCard from '@/components/media/ExpandedVideoCard';
import { mediaPublicApi } from '@/lib/media-public-api';
import { useDebounce } from '@/hooks/useDebounce';
import { useParams, useSearchParams } from 'react-router-dom';
import { ExpandedVideoProvider, useExpandedVideo } from '@/contexts/ExpandedVideoContext';

const { useBreakpoint } = Grid;

interface Video {
  id: number;
  filename: string;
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

interface Pagination {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

function MediaGalleryContent() {
  const { token } = theme.useToken();
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const { category: urlCategory } = useParams<{ category?: string }>();
  const [searchParams] = useSearchParams();
  const { state: expandedState, expandVideo } = useExpandedVideo();

  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState<Pagination>({
    total: 0,
    limit: 24,
    offset: 0,
    hasMore: false,
  });

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [sort, setSort] = useState<'recent' | 'popular' | 'most_viewed'>('recent');
  const [currentPage, setCurrentPage] = useState(1);

  // Debounce search input
  const debouncedSearch = useDebounce(searchInput, 300);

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

      if (debouncedSearch) {
        params.search = debouncedSearch;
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

  // Fetch on filter changes
  useEffect(() => {
    fetchVideos();
  }, [urlCategory, debouncedSearch, sort, currentPage]);

  // Handle URL ?expanded=123 parameter on mount
  useEffect(() => {
    const expandedId = searchParams.get('expanded');
    if (expandedId && videos.length > 0 && !expandedState.videoId) {
      const videoId = parseInt(expandedId, 10);
      const video = videos.find(v => v.id === videoId);
      if (video) {
        expandVideo(videoId, video);
      }
    }
  }, [searchParams, videos, expandVideo, expandedState.videoId]);

  const handleSortChange = (value: 'recent' | 'popular' | 'most_viewed') => {
    setSort(value);
    setCurrentPage(1); // Reset to first page
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchInput(e.target.value);
    setCurrentPage(1); // Reset to first page
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      {/* Filters Bar */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={16} md={18}>
          <Input
            placeholder="Search videos by title..."
            prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
            value={searchInput}
            onChange={handleSearchChange}
            size="large"
            allowClear
          />
        </Col>
        <Col xs={24} sm={8} md={6}>
          <Select
            value={sort}
            onChange={handleSortChange}
            size="large"
            style={{ width: '100%' }}
            options={[
              { value: 'recent', label: 'Most Recent' },
              { value: 'popular', label: 'Most Popular' },
              { value: 'most_viewed', label: 'Most Viewed' },
            ]}
          />
        </Col>
      </Row>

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
            debouncedSearch
              ? `No videos found for "${debouncedSearch}"`
              : 'No videos available'
          }
          style={{ padding: 60 }}
        />
      )}

      {/* Video Grid */}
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
            {videos.map((video) =>
              expandedState.videoId === video.id ? (
                <ExpandedVideoCard key={`expanded-${video.id}`} video={video} />
              ) : (
                <PublicVideoCard key={video.id} video={video} />
              )
            )}
          </div>

          {/* Pagination */}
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
