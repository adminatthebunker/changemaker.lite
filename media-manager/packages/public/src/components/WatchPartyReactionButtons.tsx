import { useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';

const REACTION_CONFIG = [
  { type: 'finish', emoji: '💦', label: 'Finish' },
  { type: 'ass', emoji: '🍑', label: 'Ass' },
  { type: 'cock', emoji: '🍆', label: 'Cock' },
  { type: 'tits', emoji: '🍒', label: 'Tits' },
  { type: 'head', emoji: '👅', label: 'Head' },
  { type: 'sexy', emoji: '🫦', label: 'Sexy' },
  { type: 'kinky', emoji: '😈', label: 'Kinky' },
];

interface WatchPartyReactionButtonsProps {
  partyId: number;
  disabled?: boolean;
  onReactionSent?: (reactionType: string) => void;
}

export function WatchPartyReactionButtons({
  partyId,
  disabled = false,
  onReactionSent,
}: WatchPartyReactionButtonsProps) {
  const { user } = useAuth();
  const [sending, setSending] = useState<string | null>(null);

  const sendReaction = useCallback(async (reactionType: string) => {
    if (!user || disabled || sending) return;

    setSending(reactionType);

    try {
      const token = localStorage.getItem('accessToken');
      const response = await fetch(`/api/watch-party/${partyId}/reaction`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ reactionType }),
      });

      if (response.ok) {
        onReactionSent?.(reactionType);
      } else {
        console.error('[WatchPartyReactionButtons] Failed to send reaction');
      }
    } catch (error) {
      console.error('[WatchPartyReactionButtons] Error sending reaction:', error);
    } finally {
      setSending(null);
    }
  }, [partyId, user, disabled, sending, onReactionSent]);

  if (!user) {
    return null;
  }

  return (
    <div className="flex items-center gap-1">
      {REACTION_CONFIG.map(({ type, emoji, label }) => (
        <button
          key={type}
          onClick={() => sendReaction(type)}
          disabled={disabled || sending === type}
          className={`
            p-2 rounded-lg transition-all duration-150
            hover:bg-gray-700 hover:scale-110
            active:scale-95
            disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100
            ${sending === type ? 'animate-pulse' : ''}
          `}
          title={label}
        >
          <span className="text-xl md:text-2xl">{emoji}</span>
        </button>
      ))}
    </div>
  );
}

export default WatchPartyReactionButtons;
