import { useEffect, useCallback, RefObject } from 'react';
import type { PlyrVideoPlayerHandle } from '../components/PlyrVideoPlayer';

interface UseKeyboardShortcutsOptions {
  /** Reference to the Plyr video player handle */
  playerRef: RefObject<PlyrVideoPlayerHandle>;
  /** Callback to close the expanded view */
  onClose?: () => void;
  /** Whether keyboard shortcuts are enabled (default: true) */
  enabled?: boolean;
}

/**
 * Hook for handling keyboard shortcuts for video playback.
 *
 * Shortcuts:
 * - Space / K: Toggle play/pause
 * - Left Arrow / J: Seek back 10 seconds
 * - Right Arrow / L: Seek forward 10 seconds
 * - Up Arrow: Volume up 10%
 * - Down Arrow: Volume down 10%
 * - F: Toggle fullscreen
 * - M: Toggle mute
 * - Escape: Close expanded view
 */
export function useKeyboardShortcuts({
  playerRef,
  onClose,
  enabled = true,
}: UseKeyboardShortcutsOptions) {
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Don't trigger shortcuts when typing in input fields
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    ) {
      return;
    }

    const player = playerRef.current;
    if (!player && e.key !== 'Escape') return;

    switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        e.preventDefault();
        player?.togglePlay();
        break;

      case 'ArrowLeft':
      case 'j':
      case 'J':
        e.preventDefault();
        player?.seekBackward(10);
        break;

      case 'ArrowRight':
      case 'l':
      case 'L':
        e.preventDefault();
        player?.seekForward(10);
        break;

      case 'ArrowUp':
        e.preventDefault();
        if (player) {
          const currentVolume = player.getVolume();
          player.setVolume(currentVolume + 0.1);
        }
        break;

      case 'ArrowDown':
        e.preventDefault();
        if (player) {
          const currentVolume = player.getVolume();
          player.setVolume(currentVolume - 0.1);
        }
        break;

      case 'f':
      case 'F':
        e.preventDefault();
        player?.toggleFullscreen();
        break;

      case 'm':
      case 'M':
        e.preventDefault();
        player?.toggleMute();
        break;

      case 'Escape':
        e.preventDefault();
        onClose?.();
        break;
    }
  }, [playerRef, onClose]);

  useEffect(() => {
    if (!enabled) return;

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, handleKeyDown]);
}
