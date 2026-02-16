import { useMyReactions } from '../../hooks/useMyReactions';
import { REACTION_CONFIG, REACTION_TYPES } from '../../constants/reactions';
import { formatRelativeTime } from '../../utils/dateFormat';
import type { ReactionGroup, ReactionType } from '../../types';

interface ReactionTypeCardProps {
  group: ReactionGroup;
  onClick: () => void;
}

function ReactionTypeCard({ group, onClick }: ReactionTypeCardProps) {
  const config = REACTION_CONFIG[group.reactionType];

  return (
    <button
      onClick={onClick}
      className={`relative rounded-xl overflow-hidden transition-all hover:scale-[1.02] hover:shadow-lg ring-1 ring-gray-700 hover:ring-gray-600 ${config.bgColor} ${config.hoverColor} bg-opacity-20 hover:bg-opacity-30`}
    >
      <div className="p-4 flex flex-col items-center gap-2">
        {/* Emoji */}
        <span className="text-3xl">{config.emoji}</span>

        {/* Label */}
        <span className="text-white text-sm font-medium">{config.label}</span>

        {/* Count badge */}
        <span className={`px-2 py-0.5 ${config.bgColor} text-white text-xs font-bold rounded-full`}>
          {group.count}
        </span>

        {/* Latest time */}
        {group.latestAt && (
          <span className="text-gray-400 text-xs">
            {formatRelativeTime(group.latestAt)}
          </span>
        )}
      </div>
    </button>
  );
}

interface ReactionsPanelProps {
  onSelectReactionType: (reactionType: ReactionType) => void;
}

export function ReactionsPanel({ onSelectReactionType }: ReactionsPanelProps) {
  const { groups, totalCount, loading, error, refresh } = useMyReactions();

  // Create a map for quick lookup
  const groupMap = new Map(groups.map(g => [g.reactionType, g]));

  // Show all reaction types, with zeros for types that have no reactions
  const allGroups: ReactionGroup[] = REACTION_TYPES.map(type =>
    groupMap.get(type) || { reactionType: type, count: 0, latestAt: null }
  );

  // Filter to only show types with reactions
  const activeGroups = allGroups.filter(g => g.count > 0);

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <span className="text-xl">💫</span>
          <h2 className="text-lg font-bold text-white">My Reactions</h2>
          {totalCount > 0 && (
            <span className="px-2 py-0.5 text-xs font-bold bg-purple-600 text-white rounded-full">
              {totalCount}
            </span>
          )}
        </div>
        <button
          onClick={refresh}
          className="text-gray-400 hover:text-white transition-colors"
          title="Refresh"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="p-4">
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
          </div>
        ) : error ? (
          <div className="text-center py-8">
            <p className="text-red-400 mb-2">{error}</p>
            <button
              onClick={refresh}
              className="text-purple-400 hover:text-purple-300"
            >
              Try again
            </button>
          </div>
        ) : activeGroups.length === 0 ? (
          <div className="text-center py-8">
            <span className="text-4xl mb-2 block">💫</span>
            <p className="text-gray-400">No reactions yet</p>
            <p className="text-gray-500 text-sm mt-1">
              React to videos while watching to see them here
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {activeGroups.map(group => (
              <ReactionTypeCard
                key={group.reactionType}
                group={group}
                onClick={() => onSelectReactionType(group.reactionType)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
