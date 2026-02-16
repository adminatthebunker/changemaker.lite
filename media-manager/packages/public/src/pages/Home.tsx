import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MediaGrid } from '../components/MediaGrid';
import { ContinueWatchingSection } from '../components/ContinueWatchingSection';
import type { PublicMedia } from '../types';

export function Home() {
  const [, setSearchParams] = useSearchParams();

  // Handle continue watching click - set params to open video at specific time
  const handleContinueWatching = useCallback((media: PublicMedia, initialTime: number) => {
    // Set URL params to trigger video open in MediaGrid
    setSearchParams({
      openVideo: String(media.id),
      t: String(Math.floor(initialTime)),
    });
  }, [setSearchParams]);

  return (
    <div className="min-h-full">
      <ContinueWatchingSection onPlay={handleContinueWatching} />
      <MediaGrid title="All Videos" />
    </div>
  );
}
