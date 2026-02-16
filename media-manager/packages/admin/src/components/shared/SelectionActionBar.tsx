import React, { Fragment } from 'react';

type ActionVariant = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'default';

interface ActionButton {
  id: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  variant: ActionVariant;
  icon?: React.ReactNode;
  title?: string;
}

interface ActionGroup {
  label?: string;
  actions: ActionButton[];
}

interface SelectionActionBarProps {
  isVisible: boolean;
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onClearSelection: () => void;
  actionGroups: ActionGroup[];
  showSelectAll?: boolean;
  selectAllChecked?: boolean;
}

const VARIANT_STYLES: Record<ActionVariant, string> = {
  primary: 'bg-purple-600 hover:bg-purple-700',
  success: 'bg-green-600 hover:bg-green-700',
  warning: 'bg-yellow-600 hover:bg-yellow-700',
  danger: 'bg-red-600 hover:bg-red-700',
  info: 'bg-blue-600 hover:bg-blue-700',
  default: 'bg-gray-600 hover:bg-gray-500',
};

// Variant specific styles for certain categories
const CATEGORY_VARIANT_STYLES: Record<string, string> = {
  indigo: 'bg-indigo-600 hover:bg-indigo-700',
  pink: 'bg-pink-600 hover:bg-pink-700',
  orange: 'bg-orange-600 hover:bg-orange-700',
};

export function SelectionActionBar({
  isVisible,
  selectedCount,
  totalCount,
  onSelectAll,
  onClearSelection,
  actionGroups,
  showSelectAll = true,
  selectAllChecked,
}: SelectionActionBarProps) {
  if (!isVisible) return null;

  const allSelected = selectAllChecked !== undefined
    ? selectAllChecked
    : (selectedCount === totalCount && totalCount > 0);

  return (
    <div className="fixed bottom-16 left-4 right-4 z-40 bg-gray-900/95 backdrop-blur-sm border border-gray-700 rounded-lg p-3 md:p-4 md:sticky md:top-0 md:relative md:bottom-auto md:left-auto md:right-auto">
      <div className="flex items-center justify-between flex-wrap gap-2 md:gap-4">
        {/* Left side: select all and count */}
        <div className="flex items-center gap-2 md:gap-4">
          {showSelectAll && (
            <input
              type="checkbox"
              checked={allSelected}
              onChange={onSelectAll}
              className="w-5 h-5 accent-purple-500 cursor-pointer"
            />
          )}
          <span className="text-xs md:text-sm text-gray-400">
            {selectedCount}/{totalCount}
          </span>
        </div>

        {/* Right side: action buttons */}
        <div className="flex items-center gap-2 md:gap-3 flex-wrap">
          {actionGroups.map((group, groupIdx) => (
            <Fragment key={groupIdx}>
              {groupIdx > 0 && <div className="hidden md:block w-px h-6 bg-gray-600" />}
              {group.label && (
                <span className="hidden md:inline text-sm text-gray-400">{group.label}</span>
              )}
              {group.actions.map((action) => {
                // Check if there's a special category style
                const variantStyle = CATEGORY_VARIANT_STYLES[action.variant] || VARIANT_STYLES[action.variant] || VARIANT_STYLES.default;

                return (
                  <button
                    key={action.id}
                    onClick={action.onClick}
                    disabled={action.disabled || selectedCount === 0}
                    title={action.title || action.label}
                    className={`px-2 md:px-3 py-1.5 ${variantStyle} disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg text-xs md:text-sm font-medium transition-colors flex items-center gap-1 md:gap-2 min-h-[36px]`}
                  >
                    {action.icon}
                    <span className="hidden md:inline">{action.label}</span>
                  </button>
                );
              })}
            </Fragment>
          ))}

          <button
            onClick={onClearSelection}
            className="px-3 md:px-4 py-1.5 md:py-2 bg-gray-600 hover:bg-gray-500 rounded-lg text-xs md:text-sm font-medium transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export type { SelectionActionBarProps, ActionGroup, ActionButton, ActionVariant };
