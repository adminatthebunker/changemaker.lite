import { useEffect } from 'react';
import { NotificationItem } from './NotificationItem';
import type { Notification } from '../types';

interface NotificationDropdownProps {
  notifications: Notification[];
  isLoading: boolean;
  unreadCount: number;
  hasMore: boolean;
  onNotificationClick: (notification: Notification) => void;
  onMarkAllRead: () => void;
  onLoadMore: () => void;
  onClose: () => void;
}

export function NotificationDropdown({
  notifications,
  isLoading,
  unreadCount,
  hasMore,
  onNotificationClick,
  onMarkAllRead,
  onLoadMore,
  onClose,
}: NotificationDropdownProps) {
  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[200]" onClick={onClose}>
      {/* Backdrop - visible only over sidebar area */}
      <div className="absolute inset-0 bg-black/30" />

      {/* Modal panel - positioned over sidebar */}
      <div
        className="absolute left-4 top-16 w-80 sm:w-96 bg-gray-800 border border-gray-700 rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
          <h3 className="text-sm font-semibold text-white">
            Notifications
            {unreadCount > 0 && (
              <span className="ml-2 text-xs text-purple-400">({unreadCount} new)</span>
            )}
          </h3>
          {unreadCount > 0 && (
            <button
              onClick={onMarkAllRead}
              className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
            >
              Mark all as read
            </button>
          )}
        </div>

        {/* Notifications list */}
        <div className="max-h-[400px] overflow-y-auto">
          {isLoading && notifications.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-purple-500" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-gray-500">
              <svg
                className="w-12 h-12 mb-2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
              <p className="text-sm">No notifications yet</p>
            </div>
          ) : (
            <>
              {notifications.map(notification => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onClick={() => onNotificationClick(notification)}
                />
              ))}

              {/* Load more button */}
              {hasMore && (
                <button
                  onClick={onLoadMore}
                  disabled={isLoading}
                  className="w-full py-2 text-sm text-purple-400 hover:text-purple-300 hover:bg-gray-750 transition-colors disabled:opacity-50"
                >
                  {isLoading ? 'Loading...' : 'Load more'}
                </button>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-700 px-4 py-2">
          <button
            onClick={onClose}
            className="w-full text-center text-xs text-gray-500 hover:text-gray-400 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
