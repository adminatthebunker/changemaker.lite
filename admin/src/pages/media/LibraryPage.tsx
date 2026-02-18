import { useState, useEffect, useCallback } from 'react';
import { Row, Col, Input, Select, Button, Pagination, message, Empty, Spin, Tooltip, Modal } from 'antd';
import {
  SearchOutlined,
  GlobalOutlined,
  DeleteOutlined,
  AppstoreOutlined,
  BarsOutlined,
  UploadOutlined,
  CalendarOutlined,
  CloudDownloadOutlined,
  ThunderboltOutlined,
  OrderedListOutlined,
  LockOutlined,
} from '@ant-design/icons';
import { useOutletContext } from 'react-router-dom';
import { mediaApi } from '@/lib/media-api';
import { useDebounce } from '@/hooks/useDebounce';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import type { Video, VideosListResponse, VideosListParams } from '@/types/media';
import type { AppOutletContext } from '@/types/api';
import VideoCard from '@/components/media/VideoCard';
import BulkActionsBar from '@/components/media/BulkActionsBar';
import PublishModal from '@/components/media/PublishModal';
import DeleteConfirmModal from '@/components/media/DeleteConfirmModal';
import UploadVideoDrawer from '@/components/media/UploadVideoDrawer';
import VideoViewerModal from '@/components/media/VideoViewerModal';
import QuickAnalyticsModal from '@/components/media/QuickAnalyticsModal';
import SchedulePublishModal from '@/components/media/SchedulePublishModal';
import ScheduleCalendarDrawer from '@/components/media/ScheduleCalendarDrawer';
import EditVideoModal from '@/components/media/EditVideoModal';
import FetchVideosDrawer from '@/components/media/FetchVideosDrawer';
import AddToPlaylistModal from '@/components/media/AddToPlaylistModal';
import BulkAddToPlaylistModal from '@/components/media/BulkAddToPlaylistModal';
import BulkAccessLevelModal from '@/components/media/BulkAccessLevelModal';

export default function LibraryPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const [videos, setVideos] = useState<Video[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 48, total: 0 });
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(search, 300);
  const [orientation, setOrientation] = useState<'H' | 'V' | undefined>();
  const [selectedProducers, setSelectedProducers] = useState<string[]>([]);
  const [producers, setProducers] = useState<string[]>([]);
  const [viewMode, setViewMode] = useLocalStorage<'grid' | 'compact'>('mediaViewMode', 'grid');
  const [selectedVideoIds, setSelectedVideoIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [viewerVideo, setViewerVideo] = useState<Video | null>(null);
  const [analyticsVideoId, setAnalyticsVideoId] = useState<number | null>(null);
  const [analyticsVideoTitle, setAnalyticsVideoTitle] = useState<string>('');
  const [scheduleVideo, setScheduleVideo] = useState<Video | null>(null);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [editVideo, setEditVideo] = useState<Video | null>(null);
  const [fetchDrawerOpen, setFetchDrawerOpen] = useState(false);
  const [shortsFilter, setShortsFilter] = useState<boolean | undefined>();
  const [scanningShorts, setScanningShorts] = useState(false);
  const [playlistVideoId, setPlaylistVideoId] = useState<number | null>(null);
  const [bulkPlaylistOpen, setBulkPlaylistOpen] = useState(false);
  const [bulkAccessLevelOpen, setBulkAccessLevelOpen] = useState(false);

  useEffect(() => {
    setPageHeader({
      title: 'Video Library',
      subtitle: 'Manage your media collection',
    });
  }, [setPageHeader]);

  useEffect(() => {
    fetchProducers();
  }, []);

  useEffect(() => {
    fetchVideos();
  }, [debouncedSearch, orientation, selectedProducers, shortsFilter, pagination.page, pagination.limit]);

  const fetchProducers = async () => {
    try {
      const { data } = await mediaApi.get<string[]>('/videos/producers');
      setProducers(data);
    } catch (error: any) {
      console.error('Failed to load producers:', error);
    }
  };

  const fetchVideos = useCallback(async () => {
    setLoading(true);
    try {
      const params: VideosListParams = {
        search: debouncedSearch || undefined,
        orientation,
        producers: selectedProducers.length > 0 ? selectedProducers : undefined,
        isShort: shortsFilter,
        offset: (pagination.page - 1) * pagination.limit,
        limit: pagination.limit,
      };
      const { data } = await mediaApi.get<VideosListResponse>('/videos', { params });
      setVideos(data.videos);
      setPagination((prev) => ({ ...prev, total: data.total }));
    } catch (error: any) {
      message.error(error.response?.data?.message || 'Failed to load videos');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, orientation, selectedProducers, shortsFilter, pagination.page, pagination.limit]);

  const handleScanShorts = async () => {
    setScanningShorts(true);
    try {
      const { data } = await mediaApi.post<{ classified: number; declassified: number; totalShorts: number }>(
        '/shorts/scan'
      );
      message.success(`Classified ${data.classified} shorts, declassified ${data.declassified}. Total shorts: ${data.totalShorts}`);
      fetchVideos();
    } catch (error: any) {
      message.error(error.response?.data?.message || 'Failed to scan shorts');
    } finally {
      setScanningShorts(false);
    }
  };

  const handleSelect = (id: number) => {
    setSelectedVideoIds((prev) =>
      prev.includes(id) ? prev.filter((videoId) => videoId !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedVideoIds.length === videos.length) {
      setSelectedVideoIds([]);
    } else {
      setSelectedVideoIds(videos.map((v) => v.id));
    }
  };

  const handlePublishSuccess = () => {
    setPublishModalOpen(false);
    setSelectedVideoIds([]);
    fetchVideos();
  };

  const handleUploadSuccess = () => {
    setUploadModalOpen(false);
    fetchVideos();
    fetchProducers();
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await Promise.all(selectedVideoIds.map((id) => mediaApi.delete(`/videos/${id}`)));
      message.success(`Successfully deleted ${selectedVideoIds.length} video(s)`);
      setDeleteModalOpen(false);
      setSelectedVideoIds([]);
      fetchVideos();
    } catch (error: any) {
      message.error(error.response?.data?.message || 'Failed to delete videos');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteSingle = (video: Video) => {
    Modal.confirm({
      title: 'Delete this video?',
      content: video.title || video.filename,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          await mediaApi.delete(`/videos/${video.id}`);
          message.success('Video deleted successfully');
          fetchVideos();
        } catch (error: any) {
          message.error(error.response?.data?.message || 'Failed to delete video');
        }
      },
    });
  };

  const handleEdit = (video: Video) => {
    setEditVideo(video);
  };

  const handleEditSuccess = () => {
    setEditVideo(null);
    fetchVideos();
    fetchProducers();
  };

  const handleAnalytics = (video: Video) => {
    setAnalyticsVideoId(video.id);
    setAnalyticsVideoTitle(video.title || video.filename);
  };

  const handleSchedule = (video: Video) => {
    setScheduleVideo(video);
  };

  const handleScheduleSuccess = () => {
    setScheduleVideo(null);
    fetchVideos();
  };

  const handleTogglePublish = async (video: Video) => {
    try {
      if (video.isPublished) {
        // Unpublish
        await mediaApi.post(`/videos/${video.id}/unpublish`);
        message.success(`"${video.title || video.filename}" unpublished`);
      } else {
        // Publish to default 'videos' category
        await mediaApi.post(`/videos/${video.id}/publish`, {
          category: 'videos',
        });
        message.success(`"${video.title || video.filename}" published`);
      }
      fetchVideos();
    } catch (error: any) {
      console.error('Failed to toggle publish:', error);
      message.error(error.response?.data?.message || 'Failed to toggle publish state');
    }
  };

  const colSpan = viewMode === 'grid' ? { xs: 12, sm: 8, md: 6, lg: 4 } : { xs: 24, sm: 12, md: 8 };

  return (
    <div>
      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <Input
          placeholder="Search videos..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ width: 200 }}
        />
        <Select
          placeholder="Orientation"
          options={[
            { value: 'H', label: 'Horizontal' },
            { value: 'V', label: 'Vertical' },
          ]}
          value={orientation}
          onChange={setOrientation}
          allowClear
          style={{ width: 120 }}
        />
        <Select
          mode="multiple"
          placeholder="Producer"
          options={producers.map((p) => ({ value: p, label: p }))}
          value={selectedProducers}
          onChange={setSelectedProducers}
          style={{ width: 140 }}
          maxTagCount={1}
        />
        <Select
          placeholder="Shorts"
          options={[
            { value: 'true', label: 'Shorts' },
            { value: 'false', label: 'Non-Shorts' },
          ]}
          value={shortsFilter === undefined ? undefined : String(shortsFilter)}
          onChange={(v) => setShortsFilter(v === undefined ? undefined : v === 'true')}
          allowClear
          style={{ width: 110 }}
        />
        <div style={{ flex: 1 }} />
        <Button
          type="primary"
          icon={<UploadOutlined />}
          onClick={() => setUploadModalOpen(true)}
        >
          Upload
        </Button>
        <Tooltip title="Fetch from URL">
          <Button icon={<CloudDownloadOutlined />} onClick={() => setFetchDrawerOpen(true)} />
        </Tooltip>
        <Tooltip title="Scan Shorts">
          <Button icon={<ThunderboltOutlined />} onClick={handleScanShorts} loading={scanningShorts} />
        </Tooltip>
        <Tooltip title="Schedule Calendar">
          <Button icon={<CalendarOutlined />} onClick={() => setCalendarModalOpen(true)} />
        </Tooltip>
        <Tooltip title={viewMode === 'grid' ? 'Switch to Compact' : 'Switch to Grid'}>
          <Button
            icon={viewMode === 'grid' ? <AppstoreOutlined /> : <BarsOutlined />}
            onClick={() => setViewMode(viewMode === 'grid' ? 'compact' : 'grid')}
          />
        </Tooltip>
        <Button size="small" type="text" onClick={handleSelectAll}>
          {selectedVideoIds.length === videos.length && videos.length > 0 ? 'Deselect' : 'Select All'}
        </Button>
      </div>

      {/* Stats */}
      <div style={{ marginBottom: 8, color: '#999', fontSize: 13 }}>
        {pagination.total} video{pagination.total !== 1 ? 's' : ''}
        {selectedVideoIds.length > 0 && ` · ${selectedVideoIds.length} selected`}
      </div>

      {/* Video Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin size="large" />
        </div>
      ) : videos.length === 0 ? (
        <Empty description="No videos found" />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            {videos.map((video) => (
              <Col {...colSpan} key={video.id}>
                <VideoCard
                  video={video}
                  selected={selectedVideoIds.includes(video.id)}
                  onSelect={handleSelect}
                  onClick={(v) => setViewerVideo(v)}
                  onEdit={handleEdit}
                  onPreview={(v) => setViewerVideo(v)}
                  onAnalytics={handleAnalytics}
                  onSchedule={handleSchedule}
                  onDelete={handleDeleteSingle}
                  onAddToPlaylist={(v) => setPlaylistVideoId(v.id)}
                  onRefresh={fetchVideos}
                  onTogglePublish={handleTogglePublish}
                />
              </Col>
            ))}
          </Row>

          <Pagination
            current={pagination.page}
            pageSize={pagination.limit}
            total={pagination.total}
            onChange={(page) => setPagination((prev) => ({ ...prev, page }))}
            style={{ marginTop: 24, textAlign: 'center' }}
            showSizeChanger
            onShowSizeChange={(_, size) =>
              setPagination((prev) => ({ ...prev, limit: size, page: 1 }))
            }
            pageSizeOptions={[24, 48, 96, 144]}
          />
        </>
      )}

      {/* Bulk Actions Bar */}
      <BulkActionsBar
        selectedCount={selectedVideoIds.length}
        actions={[
          {
            key: 'publish',
            label: 'Publish',
            icon: <GlobalOutlined />,
            onClick: () => setPublishModalOpen(true),
            type: 'primary',
          },
          {
            key: 'access-level',
            label: 'Access Level',
            icon: <LockOutlined />,
            onClick: () => setBulkAccessLevelOpen(true),
          },
          {
            key: 'add-to-playlist',
            label: 'Add to Playlist',
            icon: <OrderedListOutlined />,
            onClick: () => setBulkPlaylistOpen(true),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: <DeleteOutlined />,
            onClick: () => setDeleteModalOpen(true),
            danger: true,
          },
        ]}
      />

      {/* Modals */}
      <UploadVideoDrawer
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onSuccess={handleUploadSuccess}
      />

      <PublishModal
        open={publishModalOpen}
        videoIds={selectedVideoIds}
        onSuccess={handlePublishSuccess}
        onCancel={() => setPublishModalOpen(false)}
      />

      <DeleteConfirmModal
        open={deleteModalOpen}
        count={selectedVideoIds.length}
        onConfirm={handleDelete}
        onCancel={() => setDeleteModalOpen(false)}
        loading={deleting}
      />

      <VideoViewerModal
        video={viewerVideo}
        open={!!viewerVideo}
        onClose={() => setViewerVideo(null)}
      />

      {analyticsVideoId && (
        <QuickAnalyticsModal
          videoId={analyticsVideoId}
          videoTitle={analyticsVideoTitle}
          open={!!analyticsVideoId}
          onClose={() => setAnalyticsVideoId(null)}
        />
      )}

      <SchedulePublishModal
        video={scheduleVideo}
        open={!!scheduleVideo}
        onClose={() => setScheduleVideo(null)}
        onSuccess={handleScheduleSuccess}
      />

      <ScheduleCalendarDrawer
        open={calendarModalOpen}
        onClose={() => setCalendarModalOpen(false)}
        onRefresh={fetchVideos}
      />

      <EditVideoModal
        video={editVideo}
        open={!!editVideo}
        onClose={() => setEditVideo(null)}
        onSuccess={handleEditSuccess}
      />

      <FetchVideosDrawer
        open={fetchDrawerOpen}
        onClose={() => setFetchDrawerOpen(false)}
        onSuccess={() => { fetchVideos(); fetchProducers(); }}
      />

      {playlistVideoId && (
        <AddToPlaylistModal
          videoId={playlistVideoId}
          open={!!playlistVideoId}
          onClose={() => setPlaylistVideoId(null)}
        />
      )}

      <BulkAccessLevelModal
        open={bulkAccessLevelOpen}
        videoIds={selectedVideoIds}
        onClose={() => setBulkAccessLevelOpen(false)}
        onSuccess={() => {
          setBulkAccessLevelOpen(false);
          setSelectedVideoIds([]);
          fetchVideos();
        }}
      />

      <BulkAddToPlaylistModal
        videoIds={selectedVideoIds}
        open={bulkPlaylistOpen}
        onClose={() => setBulkPlaylistOpen(false)}
        onSuccess={() => {
          setBulkPlaylistOpen(false);
          setSelectedVideoIds([]);
        }}
      />
    </div>
  );
}
