import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useSidebar } from '../contexts/SidebarContext';
import { useSFWMode } from '../contexts/SFWContext';
import { LoginModal } from './LoginModal';
import { RegisterModal } from './RegisterModal';
import { ActivityFeed } from './ActivityFeed';
import { OnlineFriendsWidget } from './OnlineFriendsWidget';
import { UploadModal } from './UploadModal';
import { NotificationBell } from './NotificationBell';

const navItems = [
  { path: '/', label: 'All', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6', tooltip: 'All public media' },
  { path: '/quickies', label: 'Quickies', icon: 'M13 10V3L4 14h7v7l9-11h-7z', tooltip: 'Short-form videos under 60s' },
  { path: '/videos', label: 'Videos', icon: 'M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z', tooltip: 'Individual video clips' },
  { path: '/compilations', label: 'Compilations', icon: 'M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10', tooltip: 'Curated video compilations' },
  { path: '/curated', label: 'Curated', icon: 'M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z', tooltip: 'Hand-picked videos & compilations' },
  { path: '/playback', label: 'Playback', icon: 'M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z M21 12a9 9 0 11-18 0 9 9 0 0118 0z', tooltip: 'Most recently rendered videos' },
];

export function Sidebar() {
  const { user, isApproved, logout, isLoading } = useAuth();
  const { isCollapsed, toggleSidebar } = useSidebar();
  const { sfwMode, toggleSFWMode } = useSFWMode();
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [isContentExpanded, setIsContentExpanded] = useState(true);
  const [isActivityExpanded, setIsActivityExpanded] = useState(true);
  const [isFriendsExpanded, setIsFriendsExpanded] = useState(true);
  const [isUserExpanded, setIsUserExpanded] = useState(false);

  return (
    <>
      <aside className={`${isCollapsed ? 'w-16' : 'w-64'} h-full bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden transition-all duration-300`}>
        {/* Header */}
        <div className={`p-4 border-b border-gray-800 ${isCollapsed ? 'px-2' : 'p-6'}`}>
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <img src="/assets/logo.png" alt="Horny Curator" className={`${isCollapsed ? 'w-8 h-8' : 'w-10 h-10'} transition-all duration-300`} />
            {!isCollapsed && (
              <div className="overflow-hidden">
                <h1 className="text-xl font-bold text-white whitespace-nowrap">Horny Curator</h1>
                <p className="text-sm text-gray-400 whitespace-nowrap">NSFW Media Platform</p>
              </div>
            )}
          </div>
          {!isCollapsed && (
            <div className="mt-2 space-y-2">
              <p className="text-[10px] text-gray-500 leading-tight">World's First Self-Hosted NSFW Platform</p>
              <div className="flex items-center gap-1">
                {isApproved && <NotificationBell />}
                <button
                  onClick={toggleSFWMode}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] border rounded transition-colors ${
                    sfwMode
                      ? 'text-purple-400 border-purple-500 bg-purple-500/20 hover:bg-purple-500/30'
                      : 'text-gray-400 hover:text-white border-gray-700 hover:border-gray-600'
                  }`}
                  title={sfwMode ? 'SFW Mode ON - Click to show thumbnails' : 'SFW Mode OFF - Click to hide thumbnails'}
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {sfwMode ? (
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    ) : (
                      <>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </>
                    )}
                  </svg>
                  SFW
                </button>
                <a
                  href={`${window.location.protocol}//docs.${window.location.host.split('.').length > 2 ? window.location.host.split('.').slice(1).join('.') : window.location.host}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 rounded transition-colors"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                  </svg>
                  Docs
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Content Section - Collapsible */}
        {!isCollapsed && (
          <div className="flex items-center justify-between px-4 py-1.5 border-b border-gray-800">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Content</span>
            <button
              onClick={() => setIsContentExpanded(!isContentExpanded)}
              className="w-5 h-5 flex items-center justify-center rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
              title={isContentExpanded ? 'Collapse' : 'Expand'}
            >
              <svg
                className={`w-3 h-3 transition-transform duration-200 ${isContentExpanded ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        )}

        {(isCollapsed || isContentExpanded) && (
          <nav className={`py-4 px-2 ${isCollapsed ? 'px-2' : ''}`}>
            <ul className="space-y-1">
              {navItems.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    title={isCollapsed ? item.label : item.tooltip}
                    className={({ isActive }) =>
                      `flex items-center ${isCollapsed ? 'justify-center' : ''} gap-2 ${isCollapsed ? 'px-2' : 'px-3'} py-2 rounded-lg transition-colors ${
                        isActive
                          ? 'bg-purple-600 text-white'
                          : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                      }`
                    }
                  >
                    <svg
                      className="w-5 h-5 flex-shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d={item.icon}
                      />
                    </svg>
                    {!isCollapsed && <span className="whitespace-nowrap">{item.label}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {/* Activity & Friends - scrollable middle section */}
        {!isCollapsed && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
            {/* Activity Section Header */}
            <div className="flex items-center justify-between px-4 py-1.5 border-b border-gray-800 flex-shrink-0">
              <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Activity</span>
              <button
                onClick={() => setIsActivityExpanded(!isActivityExpanded)}
                className="w-5 h-5 flex items-center justify-center rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
                title={isActivityExpanded ? 'Collapse' : 'Expand'}
              >
                <svg
                  className={`w-3 h-3 transition-transform duration-200 ${isActivityExpanded ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
            {isActivityExpanded && (
              <div className={`${isFriendsExpanded ? 'flex-1' : ''} min-h-0 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]`}>
                <ActivityFeed />
              </div>
            )}

            {/* Online Friends Section Header */}
            <div className="flex items-center justify-between px-4 py-1.5 border-b border-gray-800 flex-shrink-0">
              <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Online</span>
              <button
                onClick={() => setIsFriendsExpanded(!isFriendsExpanded)}
                className="w-5 h-5 flex items-center justify-center rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
                title={isFriendsExpanded ? 'Collapse' : 'Expand'}
              >
                <svg
                  className={`w-3 h-3 transition-transform duration-200 ${isFriendsExpanded ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
            {isFriendsExpanded && (
              <div className={`${isActivityExpanded ? 'flex-1' : ''} min-h-0 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]`}>
                <OnlineFriendsWidget />
              </div>
            )}
          </div>
        )}

        {/* Spacer when collapsed to push auth to bottom */}
        {isCollapsed && <div className="flex-1" />}

        {/* User Section - Collapsible */}
        {!isCollapsed && (
          <div className="flex items-center justify-between px-4 py-1.5 border-t border-gray-800">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider truncate">
              {user ? user.username : 'Account'}
            </span>
            <button
              onClick={() => setIsUserExpanded(!isUserExpanded)}
              className="w-5 h-5 flex-shrink-0 flex items-center justify-center rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
              title={isUserExpanded ? 'Collapse' : 'Expand'}
            >
              <svg
                className={`w-3 h-3 transition-transform duration-200 ${isUserExpanded ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        )}

        {(isCollapsed || isUserExpanded) && (
          <div className={`${isCollapsed ? 'p-2 px-2' : 'p-2'} space-y-1 transition-all duration-200`}>
            {isLoading ? (
              <div className="flex justify-center py-2">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-500" />
              </div>
            ) : user ? (
              <>
                {!isCollapsed && (
                  <div className="px-3 py-1 text-sm">
                    <p className="text-white font-medium truncate text-sm">{user.username}</p>
                    {user.status === 'pending' && (
                      <p className="text-yellow-400 text-[10px]">Awaiting approval</p>
                    )}
                    {user.status === 'banned' && (
                      <p className="text-red-400 text-[10px]">Account suspended</p>
                    )}
                    {isApproved && (
                      <p className="text-green-400 text-[10px]">Verified member</p>
                    )}
                  </div>
                )}
                <NavLink
                  to="/dashboard"
                  title={isCollapsed ? 'My Stats' : undefined}
                  className={({ isActive }) =>
                    `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`
                  }
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">My Stats</span>}
                </NavLink>
                <NavLink
                  to="/my-playlists"
                  title={isCollapsed ? 'My Playlists' : undefined}
                  className={({ isActive }) =>
                    `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`
                  }
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">My Playlists</span>}
                </NavLink>
                <NavLink
                  to="/friends"
                  title={isCollapsed ? 'Friends' : undefined}
                  className={({ isActive }) =>
                    `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`
                  }
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Friends</span>}
                </NavLink>
                <NavLink
                  to="/watch-party"
                  title={isCollapsed ? 'Watch Party' : undefined}
                  className={({ isActive }) =>
                    `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`
                  }
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Watch Party</span>}
                </NavLink>
                {user.isTrusted && (
                  <>
                    <button
                      onClick={() => setShowUploadModal(true)}
                      title={isCollapsed ? 'Upload Video' : undefined}
                      className={`w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg transition-colors`}
                    >
                      <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                      {!isCollapsed && <span className="text-sm">Upload Video</span>}
                    </button>
                    <NavLink
                      to="/my-uploads"
                      title={isCollapsed ? 'My Uploads' : undefined}
                      className={({ isActive }) =>
                        `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                          isActive
                            ? 'bg-cyan-600 text-white'
                            : 'text-cyan-400 hover:bg-gray-800 hover:text-cyan-300'
                        }`
                      }
                    >
                      <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      {!isCollapsed && <span className="text-sm">My Uploads</span>}
                    </NavLink>
                  </>
                )}
                {user.role === 'admin' && (
                  <a
                    href={`${window.location.protocol}//admin.${window.location.host.split('.').length > 2 ? window.location.host.split('.').slice(1).join('.') : window.location.host}`}
                    title={isCollapsed ? 'Admin Panel' : undefined}
                    className={`w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 text-gray-300 hover:bg-gray-800 hover:text-white rounded-lg transition-colors`}
                  >
                    <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    {!isCollapsed && <span className="text-sm">Admin Panel</span>}
                  </a>
                )}
                <NavLink
                  to="/settings"
                  title={isCollapsed ? 'Settings' : undefined}
                  className={({ isActive }) =>
                    `w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-purple-600 text-white'
                        : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                    }`
                  }
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Settings</span>}
                </NavLink>
                <button
                  onClick={logout}
                  title={isCollapsed ? 'Sign Out' : undefined}
                  className={`w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 text-gray-300 hover:bg-gray-800 hover:text-white rounded-lg transition-colors`}
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Sign Out</span>}
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setShowLoginModal(true)}
                  title={isCollapsed ? 'Sign In' : undefined}
                  className={`w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 text-gray-300 hover:bg-gray-800 hover:text-white rounded-lg transition-colors`}
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Sign In</span>}
                </button>
                <button
                  onClick={() => setShowRegisterModal(true)}
                  title={isCollapsed ? 'Make Account' : undefined}
                  className={`w-full flex items-center ${isCollapsed ? 'justify-center' : ''} gap-3 ${isCollapsed ? 'px-2' : 'px-3'} py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors`}
                >
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                  {!isCollapsed && <span className="text-sm">Make Account</span>}
                </button>
              </>
            )}
          </div>
        )}

        {/* Collapse/Expand Toggle Button + Version */}
        <div className={`px-4 py-2 border-t border-gray-800 flex items-center ${isCollapsed ? 'justify-center px-2' : 'justify-between'}`}>
          {!isCollapsed && (
            <p className="text-[10px] text-gray-600">v1.0</p>
          )}
          <button
            onClick={toggleSidebar}
            className="w-5 h-5 flex items-center justify-center rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d={isCollapsed ? 'M9 5l7 7-7 7' : 'M15 19l-7-7 7-7'}
              />
            </svg>
          </button>
        </div>
      </aside>

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSwitchToRegister={() => {
          setShowLoginModal(false);
          setShowRegisterModal(true);
        }}
      />

      <RegisterModal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => {
          setShowRegisterModal(false);
        }}
        onSwitchToLogin={() => {
          setShowRegisterModal(false);
          setShowLoginModal(true);
        }}
      />

      <UploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
      />
    </>
  );
}
