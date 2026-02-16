import { useState } from 'react';
import { type ContainerStatus, type VramSnapshot } from '../../hooks/useDigestSSE';

interface ContainerStatusBarProps {
  activeContainers: string[];
  containerStatuses: Map<string, ContainerStatus>;
  containerHistory: Array<{ container: string; event: 'starting' | 'ready' | 'stopped'; timestamp: number }>;
  currentVram: VramSnapshot | null;
  vramSnapshots?: VramSnapshot[];
}

function getContainerStatusStyle(status: ContainerStatus['status']): {
  bg: string;
  text: string;
  dot: string;
} {
  switch (status) {
    case 'ready':
      return { bg: 'bg-green-600/30', text: 'text-green-400', dot: 'bg-green-400' };
    case 'starting':
      return { bg: 'bg-yellow-600/30', text: 'text-yellow-400', dot: 'bg-yellow-400 animate-pulse' };
    case 'stopped':
      return { bg: 'bg-gray-600/30', text: 'text-gray-400', dot: 'bg-gray-400' };
    case 'error':
      return { bg: 'bg-red-600/30', text: 'text-red-400', dot: 'bg-red-400' };
    default:
      return { bg: 'bg-gray-600/30', text: 'text-gray-400', dot: 'bg-gray-400' };
  }
}

function getVramColor(usagePercent: number): string {
  if (usagePercent >= 90) return 'bg-red-500';
  if (usagePercent >= 70) return 'bg-yellow-500';
  return 'bg-green-500';
}

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  return date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function ContainerStatusBar({
  activeContainers,
  containerStatuses,
  containerHistory,
  currentVram,
  vramSnapshots = [],
}: ContainerStatusBarProps) {
  const [showHistory, setShowHistory] = useState(false);

  // Calculate VRAM usage percentage
  const vramPercent = currentVram && currentVram.vramTotal > 0
    ? (currentVram.vramUsed / currentVram.vramTotal) * 100
    : 0;

  // Get recent history (last 10 events)
  const recentHistory = containerHistory.slice(-10).reverse();

  // If nothing to show, return null
  if (activeContainers.length === 0 && !currentVram && containerHistory.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-4 text-xs">
      {/* Active Containers */}
      {activeContainers.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-gray-400">Containers:</span>
          <div className="flex flex-wrap gap-1">
            {activeContainers.map(containerName => {
              const status = containerStatuses.get(containerName);
              const style = getContainerStatusStyle(status?.status || 'ready');
              return (
                <span
                  key={containerName}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded ${style.bg} ${style.text}`}
                  title={status?.startupTimeMs ? `Started in ${status.startupTimeMs}ms` : undefined}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                  {containerName}
                  {status?.status === 'starting' && (
                    <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* VRAM Usage */}
      {currentVram && (
        <div className="flex items-center gap-2">
          <span className="text-gray-400">VRAM:</span>
          <div className="flex items-center gap-2">
            <div className="w-24 h-2 bg-gray-700 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${getVramColor(vramPercent)}`}
                style={{ width: `${vramPercent}%` }}
              />
            </div>
            <span className="text-white font-mono">
              {(currentVram.vramUsed / 1024).toFixed(1)}/{(currentVram.vramTotal / 1024).toFixed(1)}GB
            </span>
            <span className="text-gray-500">
              ({vramPercent.toFixed(0)}%)
            </span>
          </div>
        </div>
      )}

      {/* Mini VRAM Sparkline */}
      {vramSnapshots.length > 1 && (
        <div className="flex items-end gap-px h-4" title="VRAM history">
          {vramSnapshots.slice(-20).map((snapshot, idx) => {
            const percent = snapshot.vramTotal > 0 ? (snapshot.vramUsed / snapshot.vramTotal) * 100 : 0;
            return (
              <div
                key={idx}
                className={`w-1 ${getVramColor(percent)} opacity-60`}
                style={{ height: `${Math.max(2, percent / 100 * 16)}px` }}
              />
            );
          })}
        </div>
      )}

      {/* History Toggle */}
      {containerHistory.length > 0 && (
        <div className="relative">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="flex items-center gap-1 text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>History</span>
            <svg
              className={`w-3 h-3 transition-transform ${showHistory ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {/* History Dropdown */}
          {showHistory && (
            <div className="absolute top-full right-0 mt-1 z-10 bg-gray-800 border border-gray-700 rounded-lg shadow-lg min-w-60 max-h-48 overflow-y-auto">
              <div className="p-2 space-y-1">
                {recentHistory.length === 0 ? (
                  <div className="text-gray-500 text-xs p-2">No container events yet</div>
                ) : (
                  recentHistory.map((event, idx) => {
                    const eventStyle = event.event === 'ready'
                      ? 'text-green-400'
                      : event.event === 'starting'
                        ? 'text-yellow-400'
                        : 'text-gray-400';
                    const eventIcon = event.event === 'ready'
                      ? '●'
                      : event.event === 'starting'
                        ? '◐'
                        : '○';
                    return (
                      <div key={idx} className="flex items-center gap-2 text-xs">
                        <span className="text-gray-500 font-mono">{formatTimestamp(event.timestamp)}</span>
                        <span className={eventStyle}>{eventIcon}</span>
                        <span className="text-white">{event.container}</span>
                        <span className="text-gray-500">{event.event}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ContainerStatusBar;
