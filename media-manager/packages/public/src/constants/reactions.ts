export const REACTION_CONFIG = {
  finish: { emoji: '💦', label: 'I Finished', color: 'purple', bgColor: 'bg-purple-600', hoverColor: 'hover:bg-purple-500' },
  ass: { emoji: '🍑', label: 'Ass', color: 'pink', bgColor: 'bg-pink-600', hoverColor: 'hover:bg-pink-500' },
  cock: { emoji: '🍆', label: 'Cock', color: 'indigo', bgColor: 'bg-indigo-600', hoverColor: 'hover:bg-indigo-500' },
  tits: { emoji: '🍒', label: 'Tits', color: 'red', bgColor: 'bg-red-600', hoverColor: 'hover:bg-red-500' },
  head: { emoji: '👅', label: 'Head', color: 'rose', bgColor: 'bg-rose-600', hoverColor: 'hover:bg-rose-500' },
  sexy: { emoji: '🫦', label: 'Sexy', color: 'amber', bgColor: 'bg-amber-600', hoverColor: 'hover:bg-amber-500' },
  kinky: { emoji: '😈', label: 'Kinky', color: 'violet', bgColor: 'bg-violet-600', hoverColor: 'hover:bg-violet-500' },
} as const;

export type ReactionType = keyof typeof REACTION_CONFIG;

export const REACTION_TYPES: ReactionType[] = ['finish', 'ass', 'cock', 'tits', 'head', 'sexy', 'kinky'];

export const COOLDOWN_SECONDS = 30;
export const AGGREGATION_WINDOW = 10;

// Marker colors for progress bar (Tailwind color values)
export const MARKER_COLORS: Record<ReactionType, string> = {
  finish: '#9333ea', // purple-600
  ass: '#db2777', // pink-600
  cock: '#4f46e5', // indigo-600
  tits: '#dc2626', // red-600
  head: '#e11d48', // rose-600
  sexy: '#d97706', // amber-600
  kinky: '#7c3aed', // violet-600
};
