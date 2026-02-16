import React, { useState, useRef, useCallback, useMemo } from 'react';
import { useClickOutside, useIsMobile } from '../../hooks';
import { BottomSheet } from './BottomSheet';

// Single-select filter config
interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

interface FilterConfig {
  id: string;
  placeholder: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

// Multi-select filter config
interface MultiSelectOption {
  value: string;
  label: string;
  count?: number;
}

interface MultiSelectFilterConfig {
  id: string;
  placeholder: string;
  selectedValues: string[];
  options: MultiSelectOption[];
  onSelect: (values: string[]) => void;
  onSelectAll?: () => void;
  onClearAll?: () => void;
  width?: string;
}

interface SearchConfig {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

interface FilterBarProps {
  search: SearchConfig;
  filters?: FilterConfig[];
  multiSelectFilters?: MultiSelectFilterConfig[];
  children?: React.ReactNode;
  className?: string;
}

// Shared checkbox list used by both desktop dropdown and mobile BottomSheet
function MultiSelectCheckboxList({
  options,
  selectedValues,
  onSelect,
  onSelectAll,
  onClearAll,
}: Pick<MultiSelectFilterConfig, 'options' | 'selectedValues' | 'onSelect' | 'onSelectAll' | 'onClearAll'>) {
  const handleToggle = (value: string, checked: boolean) => {
    if (checked) {
      onSelect([...selectedValues, value]);
    } else {
      onSelect(selectedValues.filter((v) => v !== value));
    }
  };

  return (
    <>
      <div className="p-2 border-b border-gray-700 flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (onClearAll) {
              onClearAll();
            } else {
              onSelect([]);
            }
          }}
          className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
        >
          Clear All
        </button>
        <button
          type="button"
          onClick={() => {
            if (onSelectAll) {
              onSelectAll();
            } else {
              onSelect(options.map((o) => o.value));
            }
          }}
          className="px-2 py-1 text-xs bg-gray-700 rounded hover:bg-gray-600"
        >
          Select All
        </button>
      </div>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex items-center px-3 py-2 hover:bg-gray-700 cursor-pointer min-h-[44px]"
        >
          <input
            type="checkbox"
            checked={selectedValues.includes(option.value)}
            onChange={(e) => handleToggle(option.value, e.target.checked)}
            className="mr-3 w-4 h-4 accent-purple-500"
          />
          <span className="truncate flex-1">{option.label}</span>
          {option.count !== undefined && (
            <span className="text-xs text-gray-500 ml-2">({option.count})</span>
          )}
        </label>
      ))}
    </>
  );
}

// Multi-select dropdown component
function MultiSelectDropdown({
  id: _id,
  placeholder,
  selectedValues,
  options,
  onSelect,
  onSelectAll,
  onClearAll,
  width = 'w-52',
}: MultiSelectFilterConfig) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();

  const closeDropdown = useCallback(() => setIsOpen(false), []);
  const refs = useMemo(() => [dropdownRef], []);
  const handlers = useMemo(() => [closeDropdown], [closeDropdown]);
  useClickOutside(refs, handlers);

  const displayText = selectedValues.length === 0
    ? placeholder
    : selectedValues.length === 1
    ? selectedValues[0]
    : `${selectedValues.length} selected`;

  return (
    <div className="relative w-full md:w-auto" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500 w-full md:${width} text-left flex items-center justify-between`}
      >
        <span className="truncate">{displayText}</span>
        <svg
          className={`w-4 h-4 ml-2 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Mobile: BottomSheet */}
      {isMobile && (
        <BottomSheet isOpen={isOpen} onClose={closeDropdown} title={placeholder}>
          <MultiSelectCheckboxList
            options={options}
            selectedValues={selectedValues}
            onSelect={onSelect}
            onSelectAll={onSelectAll}
            onClearAll={onClearAll}
          />
        </BottomSheet>
      )}

      {/* Desktop: absolute dropdown */}
      {!isMobile && isOpen && (
        <div className="absolute z-50 mt-1 w-72 bg-gray-800 border border-gray-700 rounded-lg shadow-lg max-h-64 overflow-y-auto">
          <MultiSelectCheckboxList
            options={options}
            selectedValues={selectedValues}
            onSelect={onSelect}
            onSelectAll={onSelectAll}
            onClearAll={onClearAll}
          />
        </div>
      )}
    </div>
  );
}

export function FilterBar({
  search,
  filters = [],
  multiSelectFilters = [],
  children,
  className = '',
}: FilterBarProps) {
  return (
    <div className={`flex flex-col gap-3 md:flex-row md:flex-wrap md:gap-4 md:items-center ${className}`}>
      {/* Search input */}
      <input
        type="text"
        placeholder={search.placeholder || 'Search...'}
        value={search.value}
        onChange={(e) => search.onChange(e.target.value)}
        className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500"
      />

      {/* Single-select filters */}
      {filters.map((filter) => (
        <select
          key={filter.id}
          value={filter.value}
          onChange={(e) => filter.onChange(e.target.value)}
          disabled={filter.disabled}
          className="w-full md:w-auto px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-purple-500 disabled:opacity-50"
        >
          <option value="">{filter.placeholder}</option>
          {filter.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}{opt.count !== undefined ? ` (${opt.count})` : ''}
            </option>
          ))}
        </select>
      ))}

      {/* Multi-select filters */}
      {multiSelectFilters.map((filter) => (
        <MultiSelectDropdown key={filter.id} {...filter} />
      ))}

      {/* Additional children (page-specific controls) */}
      {children}
    </div>
  );
}

export { MultiSelectDropdown };
export type { FilterBarProps, FilterConfig, FilterOption, MultiSelectFilterConfig, MultiSelectOption, SearchConfig };
