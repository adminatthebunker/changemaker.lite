import { useState, useEffect, useCallback } from 'react';

interface LandscapeModeState {
  isLandscape: boolean;
  isMobileLandscape: boolean;
  orientation: 'portrait' | 'landscape';
}

export function useLandscapeMode(): LandscapeModeState {
  const [state, setState] = useState<LandscapeModeState>(() => {
    if (typeof window === 'undefined') {
      return { isLandscape: false, isMobileLandscape: false, orientation: 'portrait' };
    }
    const isLandscape = window.innerWidth > window.innerHeight;
    const isMobileLandscape = isLandscape && window.innerHeight <= 500;
    return {
      isLandscape,
      isMobileLandscape,
      orientation: isLandscape ? 'landscape' : 'portrait',
    };
  });

  const updateOrientation = useCallback(() => {
    const isLandscape = window.innerWidth > window.innerHeight;
    const isMobileLandscape = isLandscape && window.innerHeight <= 500;
    setState({
      isLandscape,
      isMobileLandscape,
      orientation: isLandscape ? 'landscape' : 'portrait',
    });
  }, []);

  useEffect(() => {
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);

    updateOrientation();

    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, [updateOrientation]);

  return state;
}
