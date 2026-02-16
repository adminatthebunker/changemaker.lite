import { createContext, useContext, useState, useCallback, useMemo, ReactNode, useEffect } from 'react';
import type { PublicMedia } from '../types';
import { useAuth } from './AuthContext';

export interface ChatWindow {
  id: string;
  mediaId: number;
  media: PublicMedia;
  isExpanded: boolean;
  isPlaying: boolean;
  videoTime: number;
  unreadCount: number;
}

interface ChatBarContextType {
  windows: ChatWindow[];
  openChat: (media: PublicMedia, options?: { autoExpand?: boolean; videoTime?: number }) => void;
  closeChat: (mediaId: number) => void;
  toggleExpand: (mediaId: number) => void;
  minimizeToBar: (media: PublicMedia, videoTime?: number) => void;
  openChatOnly: (media: PublicMedia) => void;
  updateVideoTime: (mediaId: number, time: number) => void;
  setPlaying: (mediaId: number, playing: boolean) => void;
  incrementUnread: (mediaId: number) => void;
  clearUnread: (mediaId: number) => void;
  expandToFullModal: (mediaId: number) => PublicMedia | null;
}

const ChatBarContext = createContext<ChatBarContextType | null>(null);

const MAX_WINDOWS_DESKTOP = 3;
const MAX_WINDOWS_MOBILE = 1;

export function ChatBarProvider({ children }: { children: ReactNode }) {
  const [windows, setWindows] = useState<ChatWindow[]>([]);
  const { user } = useAuth();

  // Detect mobile viewport
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const maxWindows = isMobile ? MAX_WINDOWS_MOBILE : MAX_WINDOWS_DESKTOP;

  // Clear windows when user logs out
  useEffect(() => {
    if (!user) {
      setWindows([]);
    }
  }, [user]);

  const openChat = useCallback((media: PublicMedia, options?: { autoExpand?: boolean; videoTime?: number }) => {
    setWindows(prev => {
      // Check if already open
      const existingIndex = prev.findIndex(w => w.mediaId === media.id);
      if (existingIndex !== -1) {
        // Focus existing window - expand it if minimized
        return prev.map((w, i) =>
          i === existingIndex ? { ...w, isExpanded: true } : w
        );
      }

      const newWindow: ChatWindow = {
        id: `chat-${media.id}`,
        mediaId: media.id,
        media,
        isExpanded: options?.autoExpand ?? true,
        isPlaying: false,
        videoTime: options?.videoTime ?? 0,
        unreadCount: 0,
      };

      // If at max capacity, remove oldest minimized window (or oldest overall)
      if (prev.length >= maxWindows) {
        const minimizedIndex = prev.findIndex(w => !w.isExpanded);
        if (minimizedIndex !== -1) {
          return [...prev.slice(0, minimizedIndex), ...prev.slice(minimizedIndex + 1), newWindow];
        }
        // Remove oldest window
        return [...prev.slice(1), newWindow];
      }

      return [...prev, newWindow];
    });
  }, [maxWindows]);

  const closeChat = useCallback((mediaId: number) => {
    setWindows(prev => prev.filter(w => w.mediaId !== mediaId));
  }, []);

  const toggleExpand = useCallback((mediaId: number) => {
    setWindows(prev => prev.map(w =>
      w.mediaId === mediaId ? { ...w, isExpanded: !w.isExpanded } : w
    ));
  }, []);

  const minimizeToBar = useCallback((media: PublicMedia, videoTime?: number) => {
    setWindows(prev => {
      // Check if already open
      const existingIndex = prev.findIndex(w => w.mediaId === media.id);
      if (existingIndex !== -1) {
        // Update existing window with new video time
        return prev.map((w, i) =>
          i === existingIndex
            ? { ...w, videoTime: videoTime ?? w.videoTime, isExpanded: true, isPlaying: true }
            : w
        );
      }

      const newWindow: ChatWindow = {
        id: `chat-${media.id}`,
        mediaId: media.id,
        media,
        isExpanded: true,
        isPlaying: true,
        videoTime: videoTime ?? 0,
        unreadCount: 0,
      };

      // If at max capacity, remove oldest minimized window
      if (prev.length >= maxWindows) {
        const minimizedIndex = prev.findIndex(w => !w.isExpanded);
        if (minimizedIndex !== -1) {
          return [...prev.slice(0, minimizedIndex), ...prev.slice(minimizedIndex + 1), newWindow];
        }
        return [...prev.slice(1), newWindow];
      }

      return [...prev, newWindow];
    });
  }, [maxWindows]);

  const openChatOnly = useCallback((media: PublicMedia) => {
    setWindows(prev => {
      // Check if already open
      const existingIndex = prev.findIndex(w => w.mediaId === media.id);
      if (existingIndex !== -1) {
        // Just expand existing window, don't change playback state
        return prev.map((w, i) =>
          i === existingIndex ? { ...w, isExpanded: true } : w
        );
      }

      const newWindow: ChatWindow = {
        id: `chat-${media.id}`,
        mediaId: media.id,
        media,
        isExpanded: true,
        isPlaying: false,  // No video playback - chat only
        videoTime: 0,
        unreadCount: 0,
      };

      // If at max capacity, remove oldest minimized window
      if (prev.length >= maxWindows) {
        const minimizedIndex = prev.findIndex(w => !w.isExpanded);
        if (minimizedIndex !== -1) {
          return [...prev.slice(0, minimizedIndex), ...prev.slice(minimizedIndex + 1), newWindow];
        }
        return [...prev.slice(1), newWindow];
      }

      return [...prev, newWindow];
    });
  }, [maxWindows]);

  const updateVideoTime = useCallback((mediaId: number, time: number) => {
    setWindows(prev => prev.map(w =>
      w.mediaId === mediaId ? { ...w, videoTime: time } : w
    ));
  }, []);

  const setPlaying = useCallback((mediaId: number, playing: boolean) => {
    setWindows(prev => prev.map(w => {
      if (w.mediaId === mediaId) {
        return { ...w, isPlaying: playing };
      }
      // Pause other videos when one starts playing
      if (playing && w.isPlaying) {
        return { ...w, isPlaying: false };
      }
      return w;
    }));
  }, []);

  const incrementUnread = useCallback((mediaId: number) => {
    setWindows(prev => prev.map(w =>
      w.mediaId === mediaId ? { ...w, unreadCount: w.unreadCount + 1 } : w
    ));
  }, []);

  const clearUnread = useCallback((mediaId: number) => {
    setWindows(prev => prev.map(w =>
      w.mediaId === mediaId ? { ...w, unreadCount: 0 } : w
    ));
  }, []);

  const expandToFullModal = useCallback((mediaId: number): PublicMedia | null => {
    const window = windows.find(w => w.mediaId === mediaId);
    if (!window) return null;

    // Close the chat bar window
    setWindows(prev => prev.filter(w => w.mediaId !== mediaId));

    // Return the media for the full modal to use
    return window.media;
  }, [windows]);

  // Memoize context value to prevent unnecessary re-renders of consumers
  const value = useMemo(() => ({
    windows,
    openChat,
    closeChat,
    toggleExpand,
    minimizeToBar,
    openChatOnly,
    updateVideoTime,
    setPlaying,
    incrementUnread,
    clearUnread,
    expandToFullModal,
  }), [windows, openChat, closeChat, toggleExpand, minimizeToBar, openChatOnly, updateVideoTime, setPlaying, incrementUnread, clearUnread, expandToFullModal]);

  return (
    <ChatBarContext.Provider value={value}>
      {children}
    </ChatBarContext.Provider>
  );
}

export function useChatBar() {
  const context = useContext(ChatBarContext);
  if (!context) {
    throw new Error('useChatBar must be used within ChatBarProvider');
  }
  return context;
}
