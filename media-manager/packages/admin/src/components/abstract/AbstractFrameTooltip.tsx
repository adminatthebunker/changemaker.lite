import { useState, useRef, useEffect, ReactNode } from 'react';
import type { PotentialClip } from './hooks/useAbstractFilters';

// Sequence clip type (subset of what we need)
interface SequenceClipData {
  id: number;
  clipType: string;
  startTime: number;
  endTime: number;
  duration: number;
  position?: string | null;
  tags?: string[] | null;
  frameUrl?: string;
  reason?: string | null;
  interestScore?: number | null;
  isIncluded?: number;
  sequenceOrder: number;
}

type TooltipData = PotentialClip | SequenceClipData;

interface AbstractFrameTooltipProps {
  data: TooltipData;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}

// Type guard to check if data is PotentialClip
function isPotentialClip(data: TooltipData): data is PotentialClip {
  return 'frameIndex' in data && 'visualInterestScore' in data;
}

// Type colors for badges
const TYPE_COLORS: Record<string, string> = {
  hook: 'bg-yellow-500',
  intro: 'bg-blue-500',
  narrative: 'bg-green-500',
  action: 'bg-orange-500',
  action_peak: 'bg-orange-500',
  transition: 'bg-gray-500',
  climax: 'bg-red-500',
  outro: 'bg-purple-500',
  highlight: 'bg-purple-500',
};

// Intensity colors
const INTENSITY_COLORS: Record<string, string> = {
  soft: 'bg-green-600',
  moderate: 'bg-yellow-600',
  intense: 'bg-red-600',
};

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatTypeName(type: string): string {
  return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AbstractFrameTooltip({ data, children, disabled, className = 'inline-block' }: AbstractFrameTooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<number | null>(null);

  const showDelay = 300; // ms before showing tooltip
  const hideDelay = 100; // ms before hiding tooltip

  const handleMouseEnter = (e: React.MouseEvent) => {
    if (disabled) return;

    // Capture the element reference immediately (event.currentTarget is recycled after the event)
    const element = e.currentTarget as HTMLElement;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = window.setTimeout(() => {
      // Check if element still exists in DOM
      if (!element || !document.body.contains(element)) {
        return;
      }

      const rect = element.getBoundingClientRect();

      // Position tooltip to the right of the element, or left if near right edge
      const tooltipWidth = 400;
      const tooltipHeight = 500;
      const padding = 16;

      let x = rect.right + padding;
      let y = rect.top;

      // Check if tooltip would go off right edge
      if (x + tooltipWidth > window.innerWidth) {
        x = rect.left - tooltipWidth - padding;
      }

      // Check if tooltip would go off bottom edge
      if (y + tooltipHeight > window.innerHeight) {
        y = Math.max(padding, window.innerHeight - tooltipHeight - padding);
      }

      // Check if tooltip would go off top edge
      if (y < padding) {
        y = padding;
      }

      setPosition({ x, y });
      setIsVisible(true);
    }, showDelay);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = window.setTimeout(() => {
      setIsVisible(false);
    }, hideDelay);
  };

  // Keep tooltip visible when hovering over it
  const handleTooltipMouseEnter = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
  };

  const handleTooltipMouseLeave = () => {
    timeoutRef.current = window.setTimeout(() => {
      setIsVisible(false);
    }, hideDelay);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const frameUrl = isPotentialClip(data) ? data.frameUrl : data.frameUrl;
  const clipType = isPotentialClip(data) ? data.keyMomentType : data.clipType;
  const typeColor = TYPE_COLORS[clipType || ''] || 'bg-gray-500';

  return (
    <>
      <div
        ref={containerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={className}
      >
        {children}
      </div>

      {isVisible && (
        <div
          ref={tooltipRef}
          className="fixed z-[100] bg-gray-900 rounded-xl shadow-2xl border border-gray-700 overflow-hidden"
          style={{
            left: position.x,
            top: position.y,
            width: 400,
            maxHeight: 'calc(100vh - 32px)',
          }}
          onMouseEnter={handleTooltipMouseEnter}
          onMouseLeave={handleTooltipMouseLeave}
        >
          {/* Large image preview */}
          <div className="relative aspect-video bg-gray-800">
            {frameUrl ? (
              <img
                src={frameUrl}
                alt="Frame preview"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-600">
                No preview
              </div>
            )}

            {/* Type badge overlay */}
            {clipType && (
              <div className={`absolute top-2 left-2 px-2 py-1 text-xs font-medium text-white rounded ${typeColor}`}>
                {formatTypeName(clipType)}
              </div>
            )}

            {/* Score badge overlay */}
            {isPotentialClip(data) && (
              <div className="absolute top-2 right-2 bg-black/70 px-2 py-1 text-sm text-white rounded font-mono">
                {data.visualInterestScore}/10
              </div>
            )}
            {!isPotentialClip(data) && data.interestScore && (
              <div className="absolute top-2 right-2 bg-black/70 px-2 py-1 text-sm text-white rounded font-mono">
                {data.interestScore}/10
              </div>
            )}
          </div>

          {/* Metadata section */}
          <div className="p-4 space-y-3 max-h-64 overflow-y-auto">
            {/* Time info */}
            <div className="flex items-center gap-4 text-sm">
              {isPotentialClip(data) ? (
                <>
                  <div>
                    <span className="text-gray-500">Timestamp:</span>
                    <span className="ml-2 text-white font-mono">{formatTime(data.timestamp)}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Suggested:</span>
                    <span className="ml-2 text-white font-mono">
                      {formatTime(data.suggestedStartTime)} - {formatTime(data.suggestedEndTime)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <span className="text-gray-500">Time:</span>
                    <span className="ml-2 text-white font-mono">
                      {formatTime(data.startTime)} - {formatTime(data.endTime)}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500">Duration:</span>
                    <span className="ml-2 text-white font-mono">{data.duration}s</span>
                  </div>
                </>
              )}
            </div>

            {/* Position & Setting */}
            <div className="flex items-center gap-4 text-sm">
              {(isPotentialClip(data) ? data.position : data.position) && (
                <div>
                  <span className="text-gray-500">Position:</span>
                  <span className="ml-2 text-white capitalize">
                    {isPotentialClip(data) ? data.position : data.position}
                  </span>
                </div>
              )}
              {isPotentialClip(data) && data.setting && (
                <div>
                  <span className="text-gray-500">Setting:</span>
                  <span className="ml-2 text-white capitalize">{data.setting}</span>
                </div>
              )}
            </div>

            {/* Intensity (for potential clips) */}
            {isPotentialClip(data) && data.intensity && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-gray-500">Intensity:</span>
                <span className={`px-2 py-0.5 rounded text-white text-xs ${INTENSITY_COLORS[data.intensity] || 'bg-gray-600'}`}>
                  {data.intensity}
                </span>
              </div>
            )}

            {/* Key moment reason */}
            {isPotentialClip(data) && data.keyMomentReason && (
              <div className="text-sm">
                <span className="text-gray-500">Reason:</span>
                <p className="mt-1 text-gray-300 text-xs leading-relaxed">{data.keyMomentReason}</p>
              </div>
            )}
            {!isPotentialClip(data) && data.reason && (
              <div className="text-sm">
                <span className="text-gray-500">Reason:</span>
                <p className="mt-1 text-gray-300 text-xs leading-relaxed">{data.reason}</p>
              </div>
            )}

            {/* Description (for potential clips) */}
            {isPotentialClip(data) && data.description && (
              <div className="text-sm">
                <span className="text-gray-500">Description:</span>
                <p className="mt-1 text-gray-300 text-xs leading-relaxed">{data.description}</p>
              </div>
            )}

            {/* Notable elements (for potential clips) */}
            {isPotentialClip(data) && data.notableElements && data.notableElements.length > 0 && (
              <div className="text-sm">
                <span className="text-gray-500">Notable Elements:</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {data.notableElements.map((element, idx) => (
                    <span key={idx} className="px-2 py-0.5 bg-gray-700 text-gray-300 rounded text-xs">
                      {element}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            {((isPotentialClip(data) && data.tags.length > 0) ||
              (!isPotentialClip(data) && data.tags && data.tags.length > 0)) && (
              <div className="text-sm">
                <span className="text-gray-500">Tags:</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(isPotentialClip(data) ? data.tags : data.tags || []).map((tag, idx) => (
                    <span key={idx} className="px-2 py-0.5 bg-purple-900/50 text-purple-300 rounded text-xs">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Selection status */}
            {isPotentialClip(data) && (
              <div className="flex items-center gap-2 text-sm pt-2 border-t border-gray-700">
                {data.isSelected ? (
                  <span className="flex items-center gap-1 text-green-400">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    In sequence (Clip #{data.selectedClipId})
                  </span>
                ) : (
                  <span className="text-gray-500">Not in sequence</span>
                )}
              </div>
            )}

            {/* Sequence info for selected clips */}
            {!isPotentialClip(data) && (
              <div className="flex items-center gap-4 text-sm pt-2 border-t border-gray-700">
                <div>
                  <span className="text-gray-500">Order:</span>
                  <span className="ml-2 text-white font-mono">#{data.sequenceOrder + 1}</span>
                </div>
                <div>
                  <span className={data.isIncluded ? 'text-green-400' : 'text-gray-500'}>
                    {data.isIncluded ? 'Included' : 'Excluded'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default AbstractFrameTooltip;
