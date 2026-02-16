import { useState, useEffect, useRef } from 'react';
import { MediaGrid } from '../components/MediaGrid';
import { WatchCurationCard, type CardRect } from '../components/WatchCurationCard';
import { PlaylistModal } from '../components/PlaylistModal';
import { PlaylistCard } from '../components/PlaylistCard';
import { LoginModal } from '../components/LoginModal';
import { RegisterModal } from '../components/RegisterModal';
import { useApi } from '../hooks/useApi';
import type { PublicMedia, PlaylistSummary, PlaylistDetail, PlaylistsResponse } from '../types';

interface PlaylistResponse {
  data: PublicMedia[];
  total: number;
}

function PlaylistRow({
  title,
  playlists,
  loading,
  onPlaylistClick,
}: {
  title: string;
  playlists: PlaylistSummary[];
  loading: boolean;
  onPlaylistClick: (playlist: PlaylistSummary, rect: CardRect) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);
    }
  };

  useEffect(() => {
    checkScroll();
    const ref = scrollRef.current;
    if (ref) {
      ref.addEventListener('scroll', checkScroll);
      window.addEventListener('resize', checkScroll);
      return () => {
        ref.removeEventListener('scroll', checkScroll);
        window.removeEventListener('resize', checkScroll);
      };
    }
  }, [playlists]);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const scrollAmount = scrollRef.current.clientWidth * 0.8;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  if (loading) {
    return (
      <div className="mb-8">
        <h2 className="text-xl font-bold text-white mb-4">{title}</h2>
        <div className="flex gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="w-64 flex-shrink-0">
              <div className="aspect-video bg-gray-800 rounded-lg animate-pulse"></div>
              <div className="mt-2 h-4 bg-gray-800 rounded animate-pulse w-3/4"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (playlists.length === 0) {
    return null;
  }

  return (
    <div className="mb-8 relative">
      <h2 className="text-xl font-bold text-white mb-4">{title}</h2>

      {/* Scroll buttons */}
      {canScrollLeft && (
        <button
          onClick={() => scroll('left')}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-10 h-10 bg-black/70 hover:bg-black/90 rounded-full flex items-center justify-center text-white transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      )}
      {canScrollRight && (
        <button
          onClick={() => scroll('right')}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-10 h-10 bg-black/70 hover:bg-black/90 rounded-full flex items-center justify-center text-white transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      )}

      {/* Playlist cards */}
      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto scrollbar-hide scroll-smooth pb-2"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {playlists.map((playlist) => (
          <div key={playlist.id} className="w-64 flex-shrink-0">
            <PlaylistCard
              playlist={playlist}
              onClick={(rect) => onPlaylistClick(playlist, rect)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Curated() {
  const { get } = useApi();
  const [showPlaylist, setShowPlaylist] = useState(false);
  const [curatedPlaylist, setCuratedPlaylist] = useState<PublicMedia[]>([]);
  const [featuredPlaylists, setFeaturedPlaylists] = useState<PlaylistSummary[]>([]);
  const [popularPlaylists, setPopularPlaylists] = useState<PlaylistSummary[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingFeatured, setLoadingFeatured] = useState(true);
  const [loadingPopular, setLoadingPopular] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [cardRect, setCardRect] = useState<CardRect | null>(null);

  // Load all data on mount
  useEffect(() => {
    loadCuratedPlaylist();
    loadFeaturedPlaylists();
    loadPopularPlaylists();
  }, []);

  const loadCuratedPlaylist = async () => {
    try {
      const response = await get<PlaylistResponse>('/api/public/curated/playlist');
      setCuratedPlaylist(response.data);
    } catch (error) {
      console.error('Failed to load curated playlist:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadFeaturedPlaylists = async () => {
    try {
      const response = await get<PlaylistsResponse>('/api/playlists/featured?limit=10');
      setFeaturedPlaylists(response.data);
    } catch (error) {
      console.error('Failed to load featured playlists:', error);
    } finally {
      setLoadingFeatured(false);
    }
  };

  const loadPopularPlaylists = async () => {
    try {
      const response = await get<PlaylistsResponse>('/api/playlists/popular?limit=10');
      setPopularPlaylists(response.data);
    } catch (error) {
      console.error('Failed to load popular playlists:', error);
    } finally {
      setLoadingPopular(false);
    }
  };

  // Calculate total duration for curated
  const totalDuration = curatedPlaylist.reduce((sum, m) => sum + (m.durationSeconds || 0), 0);

  const handleOpenCuratedPlaylist = (rect: CardRect) => {
    setCardRect(rect);
    setSelectedPlaylist(null); // Clear any user playlist
    setShowPlaylist(true);
  };

  const handleOpenUserPlaylist = async (playlist: PlaylistSummary, rect: CardRect) => {
    try {
      const details = await get<PlaylistDetail>(`/api/playlists/${playlist.id}`);
      setSelectedPlaylist(details);
      setCardRect(rect);
      setShowPlaylist(true);
    } catch (error) {
      console.error('Failed to load playlist:', error);
    }
  };

  const handleClosePlaylist = () => {
    setShowPlaylist(false);
    setCardRect(null);
    setSelectedPlaylist(null);
  };

  // Determine which playlist to show
  const playlistToShow = selectedPlaylist?.videos || curatedPlaylist;
  const playlistInfo = selectedPlaylist ? {
    id: selectedPlaylist.id,
    name: selectedPlaylist.name,
    description: selectedPlaylist.description,
    creator: selectedPlaylist.creator,
    isOwner: selectedPlaylist.isOwner,
    shareToken: selectedPlaylist.shareToken,
  } : undefined;

  return (
    <>
      <div className="p-4">
        {/* Featured Playlists Section */}
        <PlaylistRow
          title="Featured Playlists"
          playlists={featuredPlaylists}
          loading={loadingFeatured}
          onPlaylistClick={handleOpenUserPlaylist}
        />

        {/* Popular Playlists Section */}
        <PlaylistRow
          title="Popular Playlists"
          playlists={popularPlaylists}
          loading={loadingPopular}
          onPlaylistClick={handleOpenUserPlaylist}
        />
      </div>

      {/* Curated Videos Section */}
      <MediaGrid
        category="curated"
        title="Curated Videos"
        firstCard={
          !loading && curatedPlaylist.length > 0 ? (
            <WatchCurationCard
              totalVideos={curatedPlaylist.length}
              totalDuration={totalDuration}
              onClick={handleOpenCuratedPlaylist}
            />
          ) : null
        }
      />

      {/* Playlist Modal */}
      {showPlaylist && playlistToShow.length > 0 && (
        <PlaylistModal
          playlist={playlistToShow}
          initialIndex={0}
          onClose={handleClosePlaylist}
          onRequestLogin={() => setShowLoginModal(true)}
          initialRect={cardRect}
          playlistInfo={playlistInfo}
        />
      )}

      {/* Login modal */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSwitchToRegister={() => {
          setShowLoginModal(false);
          setShowRegisterModal(true);
        }}
      />

      {/* Register modal */}
      <RegisterModal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => setShowRegisterModal(false)}
        onSwitchToLogin={() => {
          setShowRegisterModal(false);
          setShowLoginModal(true);
        }}
      />
    </>
  );
}
