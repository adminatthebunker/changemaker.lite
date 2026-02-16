import type { SocialLink } from '../../types';
import { PLATFORM_CONFIG, getDisplayText } from '../../utils/socialPlatforms';

interface SocialLinksSectionProps {
  links: SocialLink[];
  onEdit?: () => void;
  isPublic?: boolean;
}

export function SocialLinksSection({ links, onEdit, isPublic }: SocialLinksSectionProps) {
  if (links.length === 0 && !onEdit) {
    return null;
  }

  return (
    <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-lg font-semibold text-white">Social Links</h3>
          {isPublic !== undefined && (
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                isPublic
                  ? 'bg-green-500/20 text-green-400'
                  : 'bg-gray-600/50 text-gray-400'
              }`}
            >
              {isPublic ? 'Public' : 'Friends Only'}
            </span>
          )}
        </div>
        {onEdit && (
          <button
            onClick={onEdit}
            className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
          >
            {links.length === 0 ? 'Add Links' : 'Edit'}
          </button>
        )}
      </div>

      {links.length === 0 ? (
        <p className="text-gray-500 text-sm">No social links added yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {links.map((link) => {
            const config = PLATFORM_CONFIG[link.platform];
            const displayText = getDisplayText(link.displayName, link.url, link.platform);

            return (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all hover:scale-105"
                style={{
                  backgroundColor: `${config.color}20`,
                  color: config.color === '#000000' || config.color === '#FFFC00' ? '#fff' : config.color,
                  border: `1px solid ${config.color}40`,
                }}
              >
                <span className="text-base">{config.icon}</span>
                <span>{displayText}</span>
                <svg
                  className="w-3 h-3 opacity-50"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                  />
                </svg>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
