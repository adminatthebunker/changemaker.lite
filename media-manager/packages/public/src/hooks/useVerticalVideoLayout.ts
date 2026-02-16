import { useState, useEffect, useCallback } from 'react';

// Sidebar width in pixels (matches Tailwind w-64 = 16rem = 256px)
const SIDEBAR_WIDTH = 256;

// Minimum chat width for comfortable use
const MIN_CHAT_WIDTH = 280;

// Minimum content width (excluding sidebar) for side-by-side layout
// Calculated: vertical video (~350px at 70vh) + chat (280px) + gaps (48px) ≈ 680px
const SIDE_BY_SIDE_MIN_CONTENT = 700;

export interface VerticalVideoLayoutDimensions {
  isMobile: boolean;
  hasSidebar: boolean;
  contentWidth: number;
  canShowSideBySide: boolean;
}

function calculateDimensions(): VerticalVideoLayoutDimensions {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      hasSidebar: true,
      contentWidth: 1200,
      canShowSideBySide: true,
    };
  }

  const windowWidth = window.innerWidth;
  const isMobile = windowWidth < 768;
  const hasSidebar = !isMobile;
  const sidebarOffset = hasSidebar ? SIDEBAR_WIDTH : 0;
  const contentWidth = windowWidth - sidebarOffset;

  // Calculate if we have enough space for side-by-side
  // Video at 9:16 ratio, height-constrained to ~70vh
  // At 70vh on a typical screen, video width is roughly: 0.7 * screenHeight * (9/16)
  const estimatedVideoWidth = Math.min(
    window.innerHeight * 0.7 * (9 / 16), // Height-based
    contentWidth * 0.5 // Never more than half
  );

  const availableForChat = contentWidth - estimatedVideoWidth - 48; // 48px for padding/gaps
  const canShowSideBySide = contentWidth >= SIDE_BY_SIDE_MIN_CONTENT && availableForChat >= MIN_CHAT_WIDTH;

  return {
    isMobile,
    hasSidebar,
    contentWidth,
    canShowSideBySide,
  };
}

export function useVerticalVideoLayout(): VerticalVideoLayoutDimensions {
  const [dimensions, setDimensions] = useState<VerticalVideoLayoutDimensions>(() =>
    calculateDimensions()
  );

  const handleResize = useCallback(() => {
    setDimensions(calculateDimensions());
  }, []);

  useEffect(() => {
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [handleResize]);

  return dimensions;
}
