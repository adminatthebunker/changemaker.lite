import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ChatNotification } from '../../types';

interface ChatNotificationToastProps {
  notification: ChatNotification;
  onDismiss: () => void;
  duration?: number;
}

export function ChatNotificationToast({ notification, onDismiss, duration = 5000 }: ChatNotificationToastProps) {
  const [isVisible, setIsVisible] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    // Trigger enter animation
    requestAnimationFrame(() => {
      setIsVisible(true);
    });

    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onDismiss, 300); // Wait for exit animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  const handleView = () => {
    setIsVisible(false);
    setTimeout(() => {
      onDismiss();
      navigate(`/${notification.category}?openVideo=${notification.mediaId}&openChat=true`);
    }, 300);
  };

  return (
    <div
      className={`
        fixed bottom-20 right-4 md:bottom-4 z-50 transition-all duration-300
        ${isVisible ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
      `}
    >
      <div className="bg-gray-800 rounded-xl p-4 border-2 border-purple-500 shadow-2xl shadow-purple-500/20 max-w-sm">
        <div className="flex items-start gap-3">
          <span className="text-3xl">💬</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-purple-400 uppercase tracking-wider font-bold">
              New Reply
            </p>
            <h3 className="text-white font-bold truncate">
              {notification.username} replied
            </h3>
            <p className="text-gray-400 text-sm truncate" title={notification.mediaTitle}>
              in {notification.mediaTitle}
            </p>
            {notification.preview && (
              <p className="text-gray-500 text-xs mt-1 italic truncate">
                "{notification.preview}"
              </p>
            )}
          </div>
        </div>

        <div className="flex gap-2 mt-3">
          <button
            onClick={handleView}
            className="flex-1 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium rounded-lg transition-colors"
          >
            View
          </button>
          <button
            onClick={() => {
              setIsVisible(false);
              setTimeout(onDismiss, 300);
            }}
            className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded-lg transition-colors"
          >
            Dismiss
          </button>
        </div>

        <button
          onClick={() => {
            setIsVisible(false);
            setTimeout(onDismiss, 300);
          }}
          className="absolute top-2 right-2 text-gray-500 hover:text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

interface ChatNotificationToastContainerProps {
  notifications: ChatNotification[];
  onDismiss: (id: string) => void;
}

export function ChatNotificationToastContainer({ notifications, onDismiss }: ChatNotificationToastContainerProps) {
  if (notifications.length === 0) return null;

  // Show only the first notification, queue the rest
  const current = notifications[0];

  return (
    <ChatNotificationToast
      key={current.id}
      notification={current}
      onDismiss={() => onDismiss(current.id)}
    />
  );
}
