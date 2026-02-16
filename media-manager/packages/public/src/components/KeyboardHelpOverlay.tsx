import { useEffect, useRef } from 'react';

interface KeyboardHelpOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutGroup {
  title: string;
  shortcuts: { keys: string; description: string }[];
}

const shortcutGroups: ShortcutGroup[] = [
  {
    title: 'Navigation',
    shortcuts: [
      { keys: 'h', description: 'Move focus left' },
      { keys: 'j', description: 'Move focus down' },
      { keys: 'k', description: 'Move focus up' },
      { keys: 'l', description: 'Move focus right' },
      { keys: 'gg', description: 'Jump to first video' },
      { keys: 'G', description: 'Jump to last video' },
      { keys: '#j / #k', description: 'Move # rows down/up' },
    ],
  },
  {
    title: 'Search & Filters',
    shortcuts: [
      { keys: '/', description: 'Focus search input' },
      { keys: 'f', description: 'Toggle filter panel' },
      { keys: 's', description: 'Cycle sort order' },
      { keys: 'c', description: 'Toggle compact/normal view' },
    ],
  },
  {
    title: 'Actions',
    shortcuts: [
      { keys: 'Enter / Space', description: 'Play focused video' },
      { keys: 'a', description: 'Add to playlist' },
      { keys: 'u', description: 'Toggle upvote' },
      { keys: 'o', description: 'Open in new tab' },
    ],
  },
  {
    title: 'Playback (Expanded Video)',
    shortcuts: [
      { keys: 'Space / K', description: 'Toggle play/pause' },
      { keys: 'J / Left', description: 'Rewind 10s' },
      { keys: 'L / Right', description: 'Forward 10s' },
      { keys: 'Up / Down', description: 'Volume up/down' },
      { keys: 'F', description: 'Toggle fullscreen' },
      { keys: 'M', description: 'Toggle mute' },
    ],
  },
  {
    title: 'General',
    shortcuts: [
      { keys: '?', description: 'Show/hide this help' },
      { keys: 'Escape', description: 'Close modal / Exit mode / SFW' },
      { keys: 'Esc Esc', description: 'Quick exit (boss key)' },
    ],
  },
];

export function KeyboardHelpOverlay({ isOpen, onClose }: KeyboardHelpOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (overlayRef.current && !overlayRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div
        ref={overlayRef}
        className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl max-w-3xl w-full mx-4 max-h-[85vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="sticky top-0 bg-gray-900 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-600/20 rounded-lg">
              <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-white">Keyboard Shortcuts</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Shortcuts grid */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {shortcutGroups.map((group) => (
            <div key={group.title} className="space-y-3">
              <h3 className="text-sm font-semibold text-purple-400 uppercase tracking-wider">
                {group.title}
              </h3>
              <div className="space-y-2">
                {group.shortcuts.map((shortcut) => (
                  <div
                    key={shortcut.keys}
                    className="flex items-center justify-between gap-4 py-1.5"
                  >
                    <span className="text-gray-300 text-sm">{shortcut.description}</span>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {shortcut.keys.split(' / ').map((key, i, arr) => (
                        <span key={key} className="flex items-center gap-1">
                          <kbd className="px-2 py-1 text-xs font-mono bg-gray-800 text-gray-200 rounded border border-gray-600 shadow-sm">
                            {key}
                          </kbd>
                          {i < arr.length - 1 && (
                            <span className="text-gray-500 text-xs">or</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-700 px-6 py-4 bg-gray-800/50">
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-400">
              Vim-style navigation for power users
            </p>
            <p className="text-xs text-gray-500">
              Press <kbd className="px-1.5 py-0.5 bg-gray-700 rounded text-gray-300">?</kbd> to toggle
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
