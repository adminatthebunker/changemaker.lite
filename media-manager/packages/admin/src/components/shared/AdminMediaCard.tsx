import React, { useState } from 'react';

// Format duration in MM:SS or HH:MM:SS
function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

interface MediaCardBadge {
  label: string;
  color: string;
  title?: string;
}

type QuickActionVariant = 'default' | 'success' | 'danger' | 'warning' | 'info';

interface QuickAction {
  id: string;
  icon?: React.ReactNode;
  label?: string;
  onClick: (e: React.MouseEvent) => void;
  disabled?: boolean;
  title?: string;
  variant?: QuickActionVariant;
}

interface AdminMediaCardProps {
  id: number;
  title: string;
  subtitle?: string;
  thumbnailUrl: string | null;
  duration: number | null;
  selectionMode: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
  onClick?: () => void;
  orientation?: 'H' | 'V' | string | null;
  topRightBadge?: string;
  badges?: MediaCardBadge[];
  quickActions?: QuickAction[];
  stats?: React.ReactNode;
  quality?: string | null;
  overlay?: React.ReactNode;
  sfwMode?: boolean;
  compact?: boolean;
  disabled?: boolean;
}

const QUICK_ACTION_STYLES: Record<QuickActionVariant, string> = {
  default: 'bg-gray-600 hover:bg-gray-500',
  success: 'bg-green-600 hover:bg-green-700',
  danger: 'bg-red-600 hover:bg-red-700',
  warning: 'bg-yellow-600 hover:bg-yellow-700',
  info: 'bg-blue-600 hover:bg-blue-700',
};

// Placeholder components
function SFWPlaceholder() {
  return (
    <div className="w-full h-full bg-purple-900 flex flex-col items-center justify-center">
      <svg className="w-8 h-8 text-purple-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
      <span className="text-purple-300 text-[10px] font-medium">SFW Mode</span>
    </div>
  );
}

function NoThumbnailPlaceholder() {
  return (
    <div className="w-full h-full bg-gray-700 flex flex-col items-center justify-center">
      <svg className="w-10 h-10 text-gray-500 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg>
      <span className="text-gray-500 text-[10px]">No Thumbnail</span>
    </div>
  );
}

export function AdminMediaCard({
  id: _id,
  title,
  subtitle,
  thumbnailUrl,
  duration,
  selectionMode,
  isSelected,
  onToggleSelect,
  onClick,
  orientation,
  topRightBadge,
  badges = [],
  quickActions = [],
  stats,
  quality,
  overlay,
  sfwMode = false,
  compact = false,
  disabled = false,
}: AdminMediaCardProps) {
  const [imgError, setImgError] = useState(false);

  const handleClick = () => {
    if (selectionMode) {
      onToggleSelect();
    } else if (onClick) {
      onClick();
    }
  };

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    onToggleSelect();
  };

  return (
    <div
      className={`bg-gray-800 rounded-lg overflow-hidden group cursor-pointer transition-all ${
        isSelected ? 'ring-2 ring-purple-500' : 'hover:ring-2 hover:ring-purple-500/50'
      } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      onClick={handleClick}
    >
      {/* Thumbnail area */}
      <div className="aspect-video bg-gray-900 relative">
        {/* Selection checkbox */}
        {selectionMode && (
          <div className="absolute top-2 left-2 z-20">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={handleCheckboxChange}
              onClick={(e) => e.stopPropagation()}
              className="w-5 h-5 accent-purple-500 cursor-pointer"
            />
          </div>
        )}

        {/* Overlay (e.g., lock icon) */}
        {overlay}

        {/* Thumbnail */}
        {sfwMode ? (
          <SFWPlaceholder />
        ) : thumbnailUrl && !imgError ? (
          <img
            src={thumbnailUrl}
            alt={title}
            className="w-full h-full object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <NoThumbnailPlaceholder />
        )}

        {/* Duration badge */}
        {duration !== null && (
          <div className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/70 rounded text-xs">
            {formatDuration(duration)}
          </div>
        )}

        {/* Orientation badge - position depends on selection mode */}
        {orientation && (
          <div
            className={`absolute top-1 ${
              selectionMode ? 'right-1' : 'left-1'
            } px-1.5 py-0.5 bg-purple-600/80 rounded text-xs`}
          >
            {orientation}
          </div>
        )}

        {/* Top-right badge (alternative to orientation, e.g., category) */}
        {topRightBadge && !orientation && (
          <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-purple-600/80 rounded text-xs capitalize">
            {topRightBadge}
          </div>
        )}
      </div>

      {/* Content area */}
      <div className={compact ? 'p-1' : 'p-2'}>
        <p className="text-sm truncate" title={title}>
          {title}
        </p>

        {!compact && subtitle && (
          <p className="text-xs text-gray-400 truncate">{subtitle}</p>
        )}

        <div className="flex items-center justify-between mt-1">
          {/* Left: stats or quality */}
          <div className="flex gap-2 text-xs text-gray-500">
            {stats || (quality && <span>{quality}</span>)}
          </div>

          {/* Right: badges and quick actions */}
          <div className="flex gap-1 items-center">
            {/* Badges */}
            {badges.map((badge, idx) => (
              <span
                key={idx}
                className={`${badge.color} text-white text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded`}
                title={badge.title}
              >
                {badge.label}
              </span>
            ))}

            {/* Quick actions (only shown when NOT in selection mode) */}
            {!selectionMode && quickActions.length > 0 && (
              <div className="flex gap-1 ml-1">
                {quickActions.map((action) => (
                  <button
                    key={action.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      action.onClick(e);
                    }}
                    disabled={action.disabled || disabled}
                    title={action.title}
                    className={`px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${
                      QUICK_ACTION_STYLES[action.variant || 'default']
                    }`}
                  >
                    {action.icon}
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Lock overlay component for PublicMedia
export function LockOverlay() {
  return (
    <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-10">
      <svg className="w-12 h-12 text-red-500" fill="currentColor" viewBox="0 0 24 24">
        <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z" />
      </svg>
    </div>
  );
}

export type { AdminMediaCardProps, MediaCardBadge, QuickAction, QuickActionVariant };
