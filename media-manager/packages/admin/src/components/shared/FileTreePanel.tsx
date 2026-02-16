import React, { useState } from 'react';
import { BottomSheet } from './BottomSheet';

export interface FileTreePanelProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  children: React.ReactNode;
}

/**
 * Collapsible container panel for the file tree sidebar.
 * Hidden on mobile — a "Folders" button opens the tree in a BottomSheet instead.
 */
export function FileTreePanel({ isCollapsed, onToggleCollapse, children }: FileTreePanelProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* Mobile: Folders button + BottomSheet */}
      <div className="md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="flex items-center gap-2 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm text-gray-300 hover:text-white"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
          </svg>
          Folders
        </button>
        <BottomSheet isOpen={mobileOpen} onClose={() => setMobileOpen(false)} title="Folders">
          {children}
        </BottomSheet>
      </div>

      {/* Desktop: original collapsible panel */}
      <div
        className={`hidden md:block flex-shrink-0 bg-gray-800/50 rounded-lg border border-gray-700 transition-all duration-200 ${
          isCollapsed ? 'w-12' : 'w-64'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Tree content - hidden when collapsed */}
          {!isCollapsed && (
            <div className="flex-1 overflow-y-auto p-2">
              {children}
            </div>
          )}

          {/* Collapse/Expand button at bottom */}
          <div className={`border-t border-gray-700 ${isCollapsed ? 'p-2' : 'p-2'}`}>
            <button
              onClick={onToggleCollapse}
              className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-sm text-gray-400 hover:text-white hover:bg-gray-700/50 rounded transition-colors"
              title={isCollapsed ? 'Expand tree' : 'Collapse tree'}
            >
              <svg
                className={`w-4 h-4 transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
              {!isCollapsed && <span>Collapse</span>}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
