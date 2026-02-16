import { useRef, useEffect, useCallback } from 'react';
import { FaceThumbnailRow, type FaceData } from './FaceThumbnailRow';

export interface Scene {
  id: number;
  sceneNumber: number;
  startTime: number;
  endTime: number;
  duration: number;
  keyframeUrl: string;
  tags: string[];
  faces: FaceData[];
  dominantPosition: string | null;
  avgInterestScore: number;
  hasEyeContact: boolean;
  hasDialogue: boolean;
}

interface SceneFilmstripProps {
  scenes: Scene[];
  selectedSceneId: number | null;
  onSelectScene: (sceneId: number) => void;
  authToken?: string;
}

const CARD_WIDTH = 200;

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return secs > 0 ? `${mins}m${secs}s` : `${mins}m`;
}

function SceneCard({
  scene,
  isSelected,
  onSelect,
  authToken,
}: {
  scene: Scene;
  isSelected: boolean;
  onSelect: () => void;
  authToken?: string;
}) {
  const frameUrl = scene.keyframeUrl
    ? `${scene.keyframeUrl}${scene.keyframeUrl.includes('?') ? '&' : '?'}token=${authToken || ''}`
    : '';

  return (
    <div
      onClick={onSelect}
      className={`
        relative flex-shrink-0 transition-all duration-200 cursor-pointer
        rounded-lg overflow-hidden bg-gray-800
        ${isSelected ? 'ring-2 ring-cyan-400 scale-[1.02]' : 'hover:ring-1 hover:ring-gray-500'}
      `}
      style={{ width: CARD_WIDTH }}
    >
      {/* Scene image */}
      <div className="relative aspect-video bg-gray-900">
        {frameUrl ? (
          <img
            src={frameUrl}
            alt={`Scene ${scene.sceneNumber}`}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-500">
            No frame
          </div>
        )}

        {/* Scene number badge */}
        <div className="absolute top-1 left-1 bg-cyan-600 text-white text-[10px] px-1.5 py-0.5 rounded font-medium">
          Scene {scene.sceneNumber}
        </div>

        {/* Duration badge */}
        <div className="absolute top-1 right-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded font-mono">
          {formatDuration(scene.duration)}
        </div>

        {/* Interest score */}
        <div className={`absolute bottom-1 right-1 text-[10px] px-1.5 py-0.5 rounded font-mono
          ${scene.avgInterestScore >= 7 ? 'bg-green-500/80 text-white' :
            scene.avgInterestScore >= 5 ? 'bg-yellow-500/80 text-white' :
              'bg-black/70 text-white'}`}
        >
          {scene.avgInterestScore.toFixed(1)}
        </div>

        {/* Time range at bottom */}
        <div className="absolute bottom-0 left-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1">
          <span className="text-[10px] text-white font-mono">
            {formatTimestamp(scene.startTime)} - {formatTimestamp(scene.endTime)}
          </span>
        </div>
      </div>

      {/* Tags row */}
      <div className="px-2 py-1 bg-gray-800/80">
        <div className="flex flex-wrap gap-1 min-h-[18px]">
          {scene.tags.slice(0, 3).map((tag, idx) => (
            <span
              key={idx}
              className="text-[9px] bg-gray-700 text-gray-300 px-1.5 py-0.5 rounded"
            >
              {tag}
            </span>
          ))}
          {scene.tags.length > 3 && (
            <span className="text-[9px] text-gray-500">+{scene.tags.length - 3}</span>
          )}
        </div>
      </div>

      {/* Faces row */}
      <div className="px-2 pb-1.5 bg-gray-800/80 flex items-center justify-between">
        <FaceThumbnailRow faces={scene.faces} maxVisible={4} size="sm" />
        <div className="flex gap-1">
          {scene.hasEyeContact && (
            <span className="text-[9px] text-green-400" title="Eye contact detected">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
                <path fillRule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clipRule="evenodd" />
              </svg>
            </span>
          )}
          {scene.hasDialogue && (
            <span className="text-[9px] text-blue-400" title="Dialogue detected">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" />
              </svg>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function SceneFilmstrip({ scenes, selectedSceneId, onSelectScene, authToken }: SceneFilmstripProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);

  // Horizontal scroll with mouse wheel
  const handleWheel = useCallback((e: WheelEvent) => {
    if (containerRef.current) {
      e.preventDefault();
      containerRef.current.scrollLeft += e.deltaY;
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
      return () => container.removeEventListener('wheel', handleWheel);
    }
  }, [handleWheel]);

  // Drag scroll
  const handleMouseDown = (e: React.MouseEvent) => {
    if (containerRef.current) {
      isDraggingRef.current = true;
      startXRef.current = e.pageX - containerRef.current.offsetLeft;
      scrollLeftRef.current = containerRef.current.scrollLeft;
      containerRef.current.style.cursor = 'grabbing';
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    if (containerRef.current) {
      containerRef.current.style.cursor = 'grab';
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    e.preventDefault();
    const x = e.pageX - containerRef.current.offsetLeft;
    const walk = (x - startXRef.current) * 2;
    containerRef.current.scrollLeft = scrollLeftRef.current - walk;
  };

  if (scenes.length === 0) {
    return (
      <div className="bg-gray-800/50 rounded-lg p-4 text-center text-gray-400">
        No scenes detected. Run digest analysis first.
      </div>
    );
  }

  return (
    <div className="relative">
      <div
        ref={containerRef}
        className="flex gap-2 overflow-x-auto pb-2 cursor-grab select-none"
        style={{ scrollbarWidth: 'thin' }}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onMouseMove={handleMouseMove}
      >
        {scenes.map((scene) => (
          <SceneCard
            key={scene.id}
            scene={scene}
            isSelected={selectedSceneId === scene.id}
            onSelect={() => onSelectScene(scene.id)}
            authToken={authToken}
          />
        ))}
      </div>
    </div>
  );
}
