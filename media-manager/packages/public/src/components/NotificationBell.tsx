import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../hooks/useNotifications';
import { useNotificationSSE } from '../hooks/useNotificationSSE';
import { NotificationDropdown } from './NotificationDropdown';
import type { Notification as NotificationType } from '../types';

export function NotificationBell() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);

  const {
    notifications,
    unreadCount,
    isLoading,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    hasMore,
    loadMore,
  } = useNotifications({ limit: 10 });

  // Listen for real-time notifications
  useNotificationSSE({
    onNotification: useCallback(() => {
      // Refresh the notifications list when a new one arrives
      fetchNotifications(0);
    }, [fetchNotifications]),
    enabled: true,
  });

  const handleNotificationClick = async (notification: NotificationType) => {
    // Mark as read
    if (!notification.isRead) {
      await markAsRead(notification.id);
    }

    // Navigate if there's an action URL
    if (notification.actionUrl) {
      setIsOpen(false);
      navigate(notification.actionUrl);
    }
  };

  const handleMarkAllRead = async () => {
    await markAllAsRead();
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`relative flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-700 transition-colors ${
          isOpen ? 'bg-gray-700' : ''
        }`}
        title="Notifications"
      >
        {/* Bell icon */}
        <svg
          className="w-5 h-5 text-gray-400 hover:text-white"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>

        {/* Unread badge */}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Modal */}
      {isOpen && (
        <NotificationDropdown
          notifications={notifications}
          isLoading={isLoading}
          unreadCount={unreadCount}
          hasMore={hasMore}
          onNotificationClick={handleNotificationClick}
          onMarkAllRead={handleMarkAllRead}
          onLoadMore={loadMore}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
