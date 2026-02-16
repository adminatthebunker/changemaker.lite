import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Spin, Result } from 'antd';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import type { LandingPage as LandingPageType } from '@/types/api';
import { VideoPlayer } from '@/components/media/VideoPlayer';
import { AdvancedVideoPlayer } from '@/components/media/AdvancedVideoPlayer';

export default function PublicLandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<LandingPageType | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const videoRootsRef = useRef<Array<ReturnType<typeof createRoot>>>([]);

  useEffect(() => {
    const fetchPage = async () => {
      try {
        const { data } = await axios.get<LandingPageType>(`/api/pages/${slug}/view`);
        setPage(data);

        // Set SEO meta
        document.title = data.seoTitle || data.title;
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc && data.seoDescription) {
          metaDesc.setAttribute('content', data.seoDescription);
        }
        const metaOgImage = document.querySelector('meta[property="og:image"]');
        if (metaOgImage && data.seoImage) {
          metaOgImage.setAttribute('content', data.seoImage);
        }
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
  }, [slug]);

  // Hydrate video blocks after page renders
  useEffect(() => {
    if (!page || !contentRef.current) return;

    const hydrateVideoBlocks = () => {
      const videoBlocks = contentRef.current?.querySelectorAll('.video-block');
      if (!videoBlocks) return;

      // Clean up previous roots
      videoRootsRef.current.forEach((root) => {
        try {
          root.unmount();
        } catch (err) {
          console.error('Failed to unmount video root:', err);
        }
      });
      videoRootsRef.current = [];

      videoBlocks.forEach((blockEl) => {
        const videoIdStr = blockEl.getAttribute('data-video-id');
        const playerType = blockEl.getAttribute('data-player-type') || 'standard';
        const width = blockEl.getAttribute('data-width') || '100%';
        const height = blockEl.getAttribute('data-height') || 'auto';
        const autoplay = blockEl.getAttribute('data-autoplay') === 'true';
        const controls = blockEl.getAttribute('data-controls') !== 'false';
        const showReactions = blockEl.getAttribute('data-show-reactions') !== 'false';

        if (!videoIdStr || videoIdStr === 'PLACEHOLDER') {
          return; // Skip placeholder videos
        }

        const videoId = parseInt(videoIdStr, 10);
        if (isNaN(videoId)) {
          console.error('Invalid video ID:', videoIdStr);
          return;
        }

        // Find the placeholder div to replace
        const placeholder = blockEl.querySelector('.video-placeholder');
        if (!placeholder) {
          console.error('Video placeholder not found');
          return;
        }

        // Create a new container for React
        const container = document.createElement('div');
        placeholder.replaceWith(container);

        try {
          const root = createRoot(container);
          videoRootsRef.current.push(root);

          // Render appropriate player
          if (playerType === 'advanced') {
            root.render(
              <AdvancedVideoPlayer
                videoId={videoId}
                width={width}
                height={height}
                autoplay={autoplay}
                controls={controls}
                showReactions={showReactions}
              />
            );
          } else {
            root.render(
              <VideoPlayer
                videoId={videoId}
                width={width}
                height={height}
                autoplay={autoplay}
                controls={controls}
              />
            );
          }
        } catch (err) {
          console.error('Failed to render video player:', err);
        }
      });
    };

    // Hydrate after DOM is ready
    setTimeout(hydrateVideoBlocks, 100);

    // Cleanup on unmount
    return () => {
      videoRootsRef.current.forEach((root) => {
        try {
          root.unmount();
        } catch (err) {
          console.error('Failed to unmount video root on cleanup:', err);
        }
      });
      videoRootsRef.current = [];
    };
  }, [page]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: '#0d1b2a' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (notFound || !page) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: '#0d1b2a' }}>
        <Result
          status="404"
          title="Page Not Found"
          subTitle="The page you're looking for doesn't exist or hasn't been published yet."
          style={{ color: '#fff' }}
        />
      </div>
    );
  }

  // HTML/CSS is admin-authored via GrapesJS editor (not user-submitted content).
  // Only authenticated admins can create/edit pages, so XSS risk is accepted.
  return (
    <>
      {page.cssOutput && <style dangerouslySetInnerHTML={{ __html: page.cssOutput }} />}
      <div ref={contentRef} dangerouslySetInnerHTML={{ __html: page.htmlOutput || '' }} />
    </>
  );
}
