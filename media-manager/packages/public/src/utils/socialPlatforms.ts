import type { SocialPlatform } from '../types';

export interface PlatformConfig {
  name: string;
  icon: string;
  color: string;
  placeholder: string;
}

export const PLATFORM_CONFIG: Record<SocialPlatform, PlatformConfig> = {
  twitter: {
    name: 'Twitter/X',
    icon: '𝕏',
    color: '#000000',
    placeholder: 'https://x.com/username',
  },
  instagram: {
    name: 'Instagram',
    icon: '📷',
    color: '#E4405F',
    placeholder: 'https://instagram.com/username',
  },
  onlyfans: {
    name: 'OnlyFans',
    icon: '💙',
    color: '#00AFF0',
    placeholder: 'https://onlyfans.com/username',
  },
  fansly: {
    name: 'Fansly',
    icon: '💎',
    color: '#009FEE',
    placeholder: 'https://fansly.com/username',
  },
  reddit: {
    name: 'Reddit',
    icon: '🤖',
    color: '#FF4500',
    placeholder: 'https://reddit.com/u/username',
  },
  discord: {
    name: 'Discord',
    icon: '💬',
    color: '#5865F2',
    placeholder: 'Discord invite or username',
  },
  tiktok: {
    name: 'TikTok',
    icon: '🎵',
    color: '#000000',
    placeholder: 'https://tiktok.com/@username',
  },
  youtube: {
    name: 'YouTube',
    icon: '▶️',
    color: '#FF0000',
    placeholder: 'https://youtube.com/@channel',
  },
  twitch: {
    name: 'Twitch',
    icon: '🎮',
    color: '#9146FF',
    placeholder: 'https://twitch.tv/username',
  },
  snapchat: {
    name: 'Snapchat',
    icon: '👻',
    color: '#FFFC00',
    placeholder: 'Snapchat username',
  },
  linktree: {
    name: 'Linktree',
    icon: '🌳',
    color: '#39E09B',
    placeholder: 'https://linktr.ee/username',
  },
  custom: {
    name: 'Custom',
    icon: '🔗',
    color: '#6B7280',
    placeholder: 'https://...',
  },
};

export const SOCIAL_PLATFORMS: SocialPlatform[] = [
  'twitter',
  'instagram',
  'onlyfans',
  'fansly',
  'reddit',
  'discord',
  'tiktok',
  'youtube',
  'twitch',
  'snapchat',
  'linktree',
  'custom',
];

/**
 * Extract a display name from a URL if none is provided
 * Tries to extract the username from common social media URL patterns
 */
export function extractDisplayName(url: string, platform: SocialPlatform): string {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;

    // Remove leading/trailing slashes and get the last segment
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) {
      return urlObj.hostname;
    }

    const lastSegment = segments[segments.length - 1];

    // Handle common patterns
    switch (platform) {
      case 'twitter':
        return `@${lastSegment}`;
      case 'instagram':
        return `@${lastSegment}`;
      case 'tiktok':
        return lastSegment.startsWith('@') ? lastSegment : `@${lastSegment}`;
      case 'reddit':
        // Handle both /u/username and /user/username
        if (segments[0] === 'u' || segments[0] === 'user') {
          return `u/${segments[1] || lastSegment}`;
        }
        return lastSegment;
      case 'youtube':
        return lastSegment.startsWith('@') ? lastSegment : lastSegment;
      default:
        return lastSegment;
    }
  } catch {
    // If URL parsing fails, return the original
    return url;
  }
}

/**
 * Get the display text for a social link
 */
export function getDisplayText(
  displayName: string | null,
  url: string,
  platform: SocialPlatform
): string {
  if (displayName) {
    return displayName;
  }
  return extractDisplayName(url, platform);
}
