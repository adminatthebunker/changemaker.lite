// Pre-built "Make Account" ad variant definitions
// These are displayed as promotional cards encouraging users to register

export interface MakeAccountVariant {
  variant: string;
  title: string;
  headline: string;
  benefits: string[];
  icon: string; // SVG path
  gradient: string; // Tailwind gradient classes
  buttonText: string;
}

export const MAKE_ACCOUNT_VARIANTS: Record<string, MakeAccountVariant> = {
  playlist_promo: {
    variant: 'playlist_promo',
    title: 'Create Your Playlists',
    headline: 'Organize Your Favorites',
    benefits: [
      'Create unlimited playlists',
      'Save videos for later',
      'Share with friends',
    ],
    icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10',
    gradient: 'from-purple-600 to-pink-600',
    buttonText: 'Start Creating',
  },
  chat_promo: {
    variant: 'chat_promo',
    title: 'Join the Conversation',
    headline: 'Connect with the Community',
    benefits: [
      'Comment on videos',
      'Chat in real-time',
      'Get reply notifications',
    ],
    icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
    gradient: 'from-blue-600 to-cyan-600',
    buttonText: 'Join Now',
  },
  stats_promo: {
    variant: 'stats_promo',
    title: 'Track Your Journey',
    headline: 'Unlock Achievements',
    benefits: [
      'View watch statistics',
      'Earn achievements',
      'Track your streaks',
    ],
    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
    gradient: 'from-green-600 to-emerald-600',
    buttonText: 'Get Started',
  },
  download_promo: {
    variant: 'download_promo',
    title: 'Download Content',
    headline: 'Access Members-Only',
    benefits: [
      'Download videos',
      'Access exclusive content',
      'No restrictions',
    ],
    icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
    gradient: 'from-orange-600 to-red-600',
    buttonText: 'Unlock Access',
  },
  adfree_promo: {
    variant: 'adfree_promo',
    title: 'Go Ad-Free',
    headline: 'Uninterrupted Viewing',
    benefits: [
      'No more ads',
      'Seamless experience',
      'Support the platform',
    ],
    icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z',
    gradient: 'from-yellow-500 to-amber-600',
    buttonText: 'Sign Up Free',
  },
  // Social feature ads
  watchparty_promo: {
    variant: 'watchparty_promo',
    title: 'Watch Together',
    headline: 'Sync with Friends',
    benefits: [
      'Host private rooms',
      'Sync playback in real-time',
      'Video chat with friends',
    ],
    icon: 'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
    gradient: 'from-rose-600 to-purple-600',
    buttonText: 'Host a Party',
  },
  friends_promo: {
    variant: 'friends_promo',
    title: 'Find Your People',
    headline: 'Build Your Network',
    benefits: [
      'Add friends and see when they\'re online',
      'See what friends are watching',
      'Get activity notifications',
    ],
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
    gradient: 'from-indigo-600 to-violet-600',
    buttonText: 'Find Friends',
  },
  reactions_promo: {
    variant: 'reactions_promo',
    title: 'React in Real-Time',
    headline: 'Express Yourself',
    benefits: [
      'React at your favorite moments',
      'See community reactions',
      'Share reactions with friends',
    ],
    icon: 'M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    gradient: 'from-pink-600 to-rose-600',
    buttonText: 'Start Reacting',
  },
  quickies_promo: {
    variant: 'quickies_promo',
    title: 'Create Quickies',
    headline: 'Make Short Clips',
    benefits: [
      'Generate clips from reactions',
      'Share your best moments',
      'Build your collection',
    ],
    icon: 'M13 10V3L4 14h7v7l9-11h-7z',
    gradient: 'from-fuchsia-600 to-pink-600',
    buttonText: 'Create Quickies',
  },
  profile_promo: {
    variant: 'profile_promo',
    title: 'Customize Your Profile',
    headline: 'Show Your Style',
    benefits: [
      'Upload gallery images',
      'Add social links',
      'Personalize your page',
    ],
    icon: 'M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    gradient: 'from-teal-600 to-cyan-600',
    buttonText: 'Build Profile',
  },
};
