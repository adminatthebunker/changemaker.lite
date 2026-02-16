import React from 'react';

// Helper function to format next scheduled run
function formatNextRun(date: Date): string {
  const now = new Date();
  const diff = date.getTime() - now.getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  if (hours > 24) {
    return date.toLocaleDateString();
  } else if (hours > 0) {
    return `${hours}h ${minutes}m`;
  } else if (minutes > 0) {
    return `${minutes}m`;
  } else {
    return 'Soon';
  }
}

interface AutoScanConfig {
  enabled: boolean;
  time: string;
  loading: boolean;
  nextScheduledRun: Date | null;
  onToggle: () => void;
  onTimeChange: (time: string) => void;
}

interface ViewModeConfig {
  current: 'grid' | 'compact';
  onToggle: () => void;
}

interface SelectionModeConfig {
  active: boolean;
  onToggle: () => void;
  label?: string;
  exitLabel?: string;
}

interface AdminPageHeaderProps {
  title: string;
  stats?: React.ReactNode;
  autoScan?: AutoScanConfig;
  viewMode?: ViewModeConfig;
  selectionMode?: SelectionModeConfig;
  additionalControls?: React.ReactNode;
}

export function AdminPageHeader({
  title,
  stats,
  autoScan,
  viewMode,
  selectionMode,
  additionalControls,
}: AdminPageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <h2 className="text-xl md:text-2xl font-bold">{title}</h2>
      <div className="flex flex-wrap items-center gap-2 md:gap-4">
        {/* Stats slot */}
        {stats}

        {/* Auto-scan controls */}
        {autoScan && (
          <div className="flex items-center gap-3 bg-gray-800 rounded-lg px-3 py-2">
            <span className="text-sm text-gray-400 hidden md:inline">Auto-Scan:</span>

            {/* Toggle Switch */}
            <button
              onClick={autoScan.onToggle}
              disabled={autoScan.loading}
              className={`w-12 h-6 rounded-full transition-colors relative ${
                autoScan.enabled ? 'bg-green-500' : 'bg-gray-600'
              } ${autoScan.loading ? 'opacity-50 cursor-not-allowed' : ''}`}
              title={autoScan.enabled ? 'Disable daily auto-scan' : 'Enable daily auto-scan'}
            >
              <span
                className={`block w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-transform ${
                  autoScan.enabled ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>

            {/* Time Picker - hidden on mobile */}
            <input
              type="time"
              value={autoScan.time}
              onChange={(e) => autoScan.onTimeChange(e.target.value)}
              disabled={!autoScan.enabled || autoScan.loading}
              className="hidden md:block px-2 py-1 bg-gray-700 border border-gray-600 rounded text-sm focus:outline-none focus:border-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Set daily scan time"
            />

            {/* Next Scan Indicator - hidden on mobile */}
            {autoScan.enabled && autoScan.nextScheduledRun && (
              <span className="hidden md:inline text-xs text-gray-500">
                Next: {formatNextRun(autoScan.nextScheduledRun)}
              </span>
            )}
          </div>
        )}

        {/* View mode toggle */}
        {viewMode && (
          <button
            onClick={viewMode.onToggle}
            className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              viewMode.current === 'compact'
                ? 'bg-purple-600 hover:bg-purple-700'
                : 'bg-gray-700 hover:bg-gray-600'
            }`}
            title={viewMode.current === 'grid' ? 'Switch to compact view' : 'Switch to grid view'}
          >
            {viewMode.current === 'grid' ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            )}
            <span className="hidden md:inline">{viewMode.current === 'grid' ? 'Compact' : 'Grid'}</span>
          </button>
        )}

        {/* Selection mode button */}
        {selectionMode && (
          <button
            onClick={selectionMode.onToggle}
            className={`px-3 md:px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              selectionMode.active
                ? 'bg-purple-600 hover:bg-purple-700'
                : 'bg-gray-700 hover:bg-gray-600'
            }`}
          >
            {selectionMode.active
              ? (selectionMode.exitLabel || 'Exit Selection')
              : (selectionMode.label || 'Select Videos')}
          </button>
        )}

        {/* Additional page-specific controls */}
        {additionalControls}
      </div>
    </div>
  );
}

export type { AdminPageHeaderProps, AutoScanConfig, ViewModeConfig, SelectionModeConfig };
