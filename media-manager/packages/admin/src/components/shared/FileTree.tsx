interface Subdirectory {
  name: string;
  videoCount: number;
}

export interface DirectoryType {
  type: string;
  subdirectories: Subdirectory[];
  videoCount: number;
  hasSubdirectories: boolean;
}

export interface FileTreeProps {
  directoryTypes: DirectoryType[];
  selectedType: string | null;
  selectedSubdirectories: string[];
  expandedTypes: Set<string>;
  onSelectType: (type: string | null) => void;
  onToggleSubdirectory: (subdir: string) => void;
  onToggleExpanded: (type: string) => void;
  loading?: boolean;
}

/**
 * File tree component for displaying directory structure with selection
 */
export function FileTree({
  directoryTypes,
  selectedType,
  selectedSubdirectories,
  expandedTypes,
  onSelectType,
  onToggleSubdirectory,
  onToggleExpanded,
  loading,
}: FileTreeProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  const totalVideoCount = directoryTypes.reduce((sum, dt) => sum + dt.videoCount, 0);

  return (
    <div className="space-y-1">
      {/* "All" option */}
      <button
        onClick={() => onSelectType(null)}
        className={`w-full flex items-center justify-between px-3 py-2 rounded text-sm transition-colors ${
          selectedType === null
            ? 'bg-purple-600 text-white'
            : 'text-gray-300 hover:bg-gray-700/50 hover:text-white'
        }`}
      >
        <span className="font-medium">All</span>
        <span className={`text-xs ${selectedType === null ? 'text-purple-200' : 'text-gray-500'}`}>
          {totalVideoCount}
        </span>
      </button>

      {/* Directory types */}
      {directoryTypes.map((dt) => {
        const isSelected = selectedType === dt.type;
        const isExpanded = expandedTypes.has(dt.type);
        const hasChildren = dt.hasSubdirectories && dt.subdirectories.length > 0;

        return (
          <div key={dt.type}>
            {/* Parent directory type */}
            <div className="flex items-center">
              {/* Expand/collapse button (only if has subdirectories) */}
              {hasChildren ? (
                <button
                  onClick={() => onToggleExpanded(dt.type)}
                  className="w-6 h-6 flex items-center justify-center text-gray-500 hover:text-gray-300"
                >
                  <svg
                    className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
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
                </button>
              ) : (
                <div className="w-6" />
              )}

              {/* Directory type button */}
              <button
                onClick={() => onSelectType(dt.type)}
                className={`flex-1 flex items-center justify-between px-2 py-2 rounded text-sm transition-colors ${
                  isSelected
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-300 hover:bg-gray-700/50 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderIcon />
                  <span>{dt.type}</span>
                </span>
                <span className={`text-xs ${isSelected ? 'text-purple-200' : 'text-gray-500'}`}>
                  {dt.videoCount}
                </span>
              </button>
            </div>

            {/* Subdirectories (expandable) */}
            {hasChildren && isExpanded && (
              <div className="ml-6 mt-1 space-y-0.5 border-l border-gray-700 pl-2">
                {dt.subdirectories.map((subdir) => {
                  const isSubSelected = selectedSubdirectories.includes(subdir.name);

                  return (
                    <label
                      key={subdir.name}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded text-sm cursor-pointer transition-colors ${
                        isSubSelected
                          ? 'bg-purple-600/30 text-purple-200'
                          : 'text-gray-400 hover:bg-gray-700/50 hover:text-gray-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSubSelected}
                        onChange={() => onToggleSubdirectory(subdir.name)}
                        className="w-3.5 h-3.5 accent-purple-500 rounded"
                      />
                      <span className="flex-1 truncate">{subdir.name}</span>
                      <span className="text-xs text-gray-500">{subdir.videoCount}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function FolderIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
      />
    </svg>
  );
}
