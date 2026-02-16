import { useState } from 'react';
import type { WatchPartyParticipant } from '../types';

interface WatchPartyParticipantsProps {
  participants: WatchPartyParticipant[];
  hostId: number;
  currentUserId?: number;
  maxParticipants: number;
  isHost: boolean;
  onKick?: (userId: number) => void;
}

export function WatchPartyParticipants({
  participants,
  hostId,
  currentUserId,
  maxParticipants,
  isHost,
  onKick,
}: WatchPartyParticipantsProps) {
  const [showKickMenu, setShowKickMenu] = useState<number | null>(null);
  const connectedParticipants = participants.filter(p => p.isConnected);
  const disconnectedParticipants = participants.filter(p => !p.isConnected);

  return (
    <div className="flex items-center gap-3">
      {/* Label */}
      <span className="text-xs text-gray-500 flex-shrink-0">Participants</span>

      {/* Participant chips - horizontal scrollable */}
      <div className="flex items-center gap-2 flex-wrap">
        {connectedParticipants.map((participant) => (
          <div
            key={participant.userId}
            className="relative flex items-center gap-1.5 px-2 py-1 bg-gray-800 rounded-full text-xs"
            onMouseEnter={() => isHost && participant.userId !== currentUserId && setShowKickMenu(participant.userId)}
            onMouseLeave={() => setShowKickMenu(null)}
          >
            {/* Online indicator */}
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 flex-shrink-0" />

            {/* Username */}
            <span className={participant.userId === currentUserId ? 'text-purple-400' : 'text-gray-300'}>
              {participant.username}
            </span>

            {/* Host badge */}
            {participant.userId === hostId && (
              <span className="text-yellow-500">(Host)</span>
            )}

            {/* You badge */}
            {participant.userId === currentUserId && (
              <span className="text-gray-500">(You)</span>
            )}

            {/* Kick button on hover */}
            {isHost && participant.userId !== currentUserId && showKickMenu === participant.userId && onKick && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onKick(participant.userId);
                  setShowKickMenu(null);
                }}
                className="ml-1 text-red-400 hover:text-red-300 transition-colors"
                title="Remove from party"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        ))}

        {/* Disconnected participants (smaller, grayed out) */}
        {disconnectedParticipants.map((participant) => (
          <div
            key={participant.userId}
            className="flex items-center gap-1.5 px-2 py-1 bg-gray-800/50 rounded-full text-xs opacity-50"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-gray-600 flex-shrink-0" />
            <span className="text-gray-500">{participant.username}</span>
          </div>
        ))}
      </div>

      {/* Count */}
      <span className="text-xs text-gray-400 flex-shrink-0 ml-auto">
        {connectedParticipants.length}/{maxParticipants}
      </span>
    </div>
  );
}
