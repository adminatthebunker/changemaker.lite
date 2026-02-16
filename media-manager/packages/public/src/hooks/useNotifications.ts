import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type {
  Notification,
  NotificationsResponse,
  NotificationCountResponse,
  MarkReadResponse,
  MarkAllReadResponse,
} from '../types';
import { API_BASE } from '../config/api';

function getToken(): string | null {
  return localStorage.getItem('accessToken');
}

interface UseNotificationsOptions {
  limit?: number;
  unreadOnly?: boolean;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

interface UseNotificationsResult {
  notifications: Notification[];
  unreadCount: number;
  total: number;
  isLoading: boolean;
  error: string | null;
  fetchNotifications: (offset?: number) => Promise<void>;
  markAsRead: (notificationId: number) => Promise<boolean>;
  markAllAsRead: () => Promise<number>;
  deleteNotification: (notificationId: number) => Promise<boolean>;
  refreshUnreadCount: () => Promise<void>;
  hasMore: boolean;
  offset: number;
  loadMore: () => Promise<void>;
}

export function useNotifications(options: UseNotificationsOptions = {}): UseNotificationsResult {
  const { limit = 20, unreadOnly = false, autoRefresh = false, refreshInterval = 30000 } = options;
  const { isApproved } = useAuth();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async (newOffset: number = 0) => {
    const token = getToken();
    if (!token || !isApproved) return;

    setIsLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        limit: limit.toString(),
        offset: newOffset.toString(),
      });
      if (unreadOnly) {
        params.set('unreadOnly', 'true');
      }

      const response = await fetch(`${API_BASE}/api/notifications?${params}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to fetch notifications');
      }

      const data: NotificationsResponse = await response.json();

      if (newOffset === 0) {
        setNotifications(data.data);
      } else {
        setNotifications(prev => [...prev, ...data.data]);
      }

      setUnreadCount(data.unreadCount);
      setTotal(data.total);
      setOffset(newOffset + data.data.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, [isApproved, limit, unreadOnly]);

  const refreshUnreadCount = useCallback(async () => {
    const token = getToken();
    if (!token || !isApproved) return;

    try {
      const response = await fetch(`${API_BASE}/api/notifications/count`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data: NotificationCountResponse = await response.json();
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Silently fail for count refresh
    }
  }, [isApproved]);

  const markAsRead = useCallback(async (notificationId: number): Promise<boolean> => {
    const token = getToken();
    if (!token || !isApproved) return false;

    try {
      const response = await fetch(`${API_BASE}/api/notifications/${notificationId}/read`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return false;

      const data: MarkReadResponse = await response.json();

      // Update local state
      setNotifications(prev =>
        prev.map(n =>
          n.id === notificationId
            ? { ...n, isRead: true, readAt: new Date().toISOString() }
            : n
        )
      );
      setUnreadCount(data.unreadCount);

      return true;
    } catch {
      return false;
    }
  }, [isApproved]);

  const markAllAsRead = useCallback(async (): Promise<number> => {
    const token = getToken();
    if (!token || !isApproved) return 0;

    try {
      const response = await fetch(`${API_BASE}/api/notifications/read-all`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return 0;

      const data: MarkAllReadResponse = await response.json();

      // Update local state
      setNotifications(prev =>
        prev.map(n => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
      );
      setUnreadCount(0);

      return data.markedCount;
    } catch {
      return 0;
    }
  }, [isApproved]);

  const deleteNotification = useCallback(async (notificationId: number): Promise<boolean> => {
    const token = getToken();
    if (!token || !isApproved) return false;

    try {
      const response = await fetch(`${API_BASE}/api/notifications/${notificationId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return false;

      const data: MarkReadResponse = await response.json();

      // Remove from local state
      setNotifications(prev => prev.filter(n => n.id !== notificationId));
      setUnreadCount(data.unreadCount);
      setTotal(prev => prev - 1);

      return true;
    } catch {
      return false;
    }
  }, [isApproved]);

  const loadMore = useCallback(async () => {
    if (!isLoading && offset < total) {
      await fetchNotifications(offset);
    }
  }, [isLoading, offset, total, fetchNotifications]);

  // Initial fetch
  useEffect(() => {
    const token = getToken();
    if (token && isApproved) {
      fetchNotifications(0);
    }
  }, [isApproved, fetchNotifications]);

  // Auto-refresh
  useEffect(() => {
    const token = getToken();
    if (!autoRefresh || !token || !isApproved) return;

    const interval = setInterval(refreshUnreadCount, refreshInterval);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, isApproved, refreshUnreadCount]);

  return {
    notifications,
    unreadCount,
    total,
    isLoading,
    error,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshUnreadCount,
    hasMore: offset < total,
    offset,
    loadMore,
  };
}

// Simpler hook just for unread count (for badge)
export function useUnreadNotificationCount(): { unreadCount: number; refresh: () => Promise<void> } {
  const { isApproved } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token || !isApproved) return;

    try {
      const response = await fetch(`${API_BASE}/api/notifications/count`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data: NotificationCountResponse = await response.json();
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Silently fail
    }
  }, [isApproved]);

  useEffect(() => {
    const token = getToken();
    if (token && isApproved) {
      refresh();
    }
  }, [isApproved, refresh]);

  return { unreadCount, refresh };
}
