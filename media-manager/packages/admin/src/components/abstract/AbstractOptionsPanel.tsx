import { useState, useRef } from 'react';

export interface CaptionStyle {
  position: 'bottom' | 'top';
  fontSize: 'small' | 'medium' | 'large';
}

export interface AbstractOptions {
  burnCaptions: boolean;
  captionStyle: CaptionStyle;
  closingAdImagePath: string | null;
  closingAdDuration: number;
  name: string;
}

interface AbstractOptionsPanelProps {
  options: AbstractOptions;
  onOptionsChange: (options: AbstractOptions) => void;
  onUploadAdFrame: (file: File) => Promise<{ path: string; previewUrl: string }>;
  adFramePreviewUrl?: string;
  compact?: boolean;
}

export function AbstractOptionsPanel({
  options,
  onOptionsChange,
  onUploadAdFrame,
  adFramePreviewUrl,
  compact = false,
}: AbstractOptionsPanelProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setUploadError('Invalid file type. Allowed: JPEG, PNG, WebP');
      return;
    }

    setUploading(true);
    setUploadError(null);

    try {
      const result = await onUploadAdFrame(file);
      onOptionsChange({
        ...options,
        closingAdImagePath: result.path,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const clearAdFrame = () => {
    onOptionsChange({
      ...options,
      closingAdImagePath: null,
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Compact horizontal layout for top bar
  if (compact) {
    return (
      <div className="flex items-center gap-4 text-xs">
        {/* Compilation name */}
        <div className="flex items-center gap-2">
          <span className="text-gray-400">Name:</span>
          <input
            type="text"
            value={options.name}
            onChange={(e) => onOptionsChange({ ...options, name: e.target.value })}
            placeholder="Highlights"
            className="px-2 py-0.5 bg-gray-700 border border-gray-600 rounded text-gray-300 w-32 focus:outline-none focus:border-purple-500"
          />
        </div>

        <div className="w-px h-4 bg-gray-600" />

        {/* Caption toggle + options */}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.burnCaptions}
              onChange={(e) =>
                onOptionsChange({ ...options, burnCaptions: e.target.checked })
              }
              className="w-3 h-3 rounded border-gray-600 bg-gray-700 text-purple-500 focus:ring-purple-500"
            />
            <span className="text-gray-300">Captions</span>
          </label>

          {options.burnCaptions && (
            <>
              <select
                value={options.captionStyle.position}
                onChange={(e) =>
                  onOptionsChange({
                    ...options,
                    captionStyle: { ...options.captionStyle, position: e.target.value as 'bottom' | 'top' },
                  })
                }
                className="px-1.5 py-0.5 bg-gray-700 border border-gray-600 rounded text-gray-300 focus:outline-none focus:border-purple-500"
              >
                <option value="bottom">Bottom</option>
                <option value="top">Top</option>
              </select>

              <select
                value={options.captionStyle.fontSize}
                onChange={(e) =>
                  onOptionsChange({
                    ...options,
                    captionStyle: { ...options.captionStyle, fontSize: e.target.value as 'small' | 'medium' | 'large' },
                  })
                }
                className="px-1.5 py-0.5 bg-gray-700 border border-gray-600 rounded text-gray-300 focus:outline-none focus:border-purple-500"
              >
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </>
          )}
        </div>

        <div className="w-px h-4 bg-gray-600" />

        {/* Ad Frame */}
        <div className="flex items-center gap-2">
          {options.closingAdImagePath && adFramePreviewUrl ? (
            <>
              <div className="w-8 h-5 bg-gray-900 rounded overflow-hidden flex-shrink-0">
                <img
                  src={adFramePreviewUrl}
                  alt="Ad"
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="text-gray-400">{options.closingAdDuration}s</span>
              <button
                onClick={clearAdFrame}
                className="text-red-400 hover:text-red-300"
              >
                ×
              </button>
            </>
          ) : (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-0.5 bg-gray-700 border border-gray-600 rounded text-gray-400 hover:text-white hover:border-gray-500 transition-colors"
            >
              {uploading ? '...' : '+ Ad Frame'}
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />

        {uploadError && (
          <span className="text-red-400">{uploadError}</span>
        )}
      </div>
    );
  }

  // Full vertical layout (fallback)
  return (
    <div className="bg-gray-800 rounded-lg p-4 space-y-4">
      <h4 className="font-medium text-white">Generation Options</h4>

      {/* Compilation Name */}
      <div>
        <label className="block text-xs text-gray-400 mb-1">Compilation Name</label>
        <input
          type="text"
          value={options.name}
          onChange={(e) => onOptionsChange({ ...options, name: e.target.value })}
          placeholder="Highlights"
          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-purple-500"
        />
        <p className="text-xs text-gray-500 mt-1">Leave empty for default "Highlights"</p>
      </div>

      {/* Divider */}
      <hr className="border-gray-700" />

      {/* Caption Settings */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={options.burnCaptions}
              onChange={(e) =>
                onOptionsChange({ ...options, burnCaptions: e.target.checked })
              }
              className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-purple-500 focus:ring-purple-500"
            />
            <span className="text-sm text-white">Burn captions into video</span>
          </label>
        </div>

        {/* Caption style options - only show when captions enabled */}
        {options.burnCaptions && (
          <div className="pl-6 space-y-3 border-l-2 border-purple-500/30">
            {/* Position */}
            <div>
              <label className="block text-xs text-gray-400 mb-1">Position</label>
              <div className="flex gap-2">
                {(['bottom', 'top'] as const).map((pos) => (
                  <button
                    key={pos}
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        captionStyle: { ...options.captionStyle, position: pos },
                      })
                    }
                    className={`
                      px-3 py-1 text-sm rounded capitalize
                      ${options.captionStyle.position === pos
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }
                    `}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Font size */}
            <div>
              <label className="block text-xs text-gray-400 mb-1">Font Size</label>
              <div className="flex gap-2">
                {(['small', 'medium', 'large'] as const).map((size) => (
                  <button
                    key={size}
                    onClick={() =>
                      onOptionsChange({
                        ...options,
                        captionStyle: { ...options.captionStyle, fontSize: size },
                      })
                    }
                    className={`
                      px-3 py-1 text-sm rounded capitalize
                      ${options.captionStyle.fontSize === size
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }
                    `}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Divider */}
      <hr className="border-gray-700" />

      {/* Closing Ad Frame */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-white">Closing Ad Frame</span>
          {options.closingAdImagePath && (
            <button
              onClick={clearAdFrame}
              className="text-xs text-red-400 hover:text-red-300"
            >
              Clear
            </button>
          )}
        </div>

        {/* Preview or upload */}
        {options.closingAdImagePath && adFramePreviewUrl ? (
          <div className="space-y-2">
            <div className="relative aspect-video bg-gray-900 rounded overflow-hidden w-40">
              <img
                src={adFramePreviewUrl}
                alt="Closing ad frame"
                className="w-full h-full object-contain"
              />
            </div>
            <p className="text-xs text-gray-400">
              Will display for {options.closingAdDuration}s at end
            </p>
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`
              border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors
              ${uploading ? 'border-purple-500 bg-purple-500/10' : 'border-gray-600 hover:border-gray-500 hover:bg-gray-700/30'}
            `}
          >
            {uploading ? (
              <div className="flex items-center justify-center gap-2">
                <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-gray-300">Uploading...</span>
              </div>
            ) : (
              <>
                <svg
                  className="w-8 h-8 mx-auto text-gray-500 mb-2"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <p className="text-sm text-gray-400">Click to upload ad frame</p>
                <p className="text-xs text-gray-500 mt-1">JPG, PNG, WebP</p>
              </>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />

        {uploadError && (
          <p className="text-xs text-red-400">{uploadError}</p>
        )}

        {/* Duration (only show when ad frame is set) */}
        {options.closingAdImagePath && (
          <div>
            <label className="block text-xs text-gray-400 mb-1">
              Duration (seconds)
            </label>
            <input
              type="number"
              min={3}
              max={10}
              value={options.closingAdDuration}
              onChange={(e) =>
                onOptionsChange({
                  ...options,
                  closingAdDuration: Math.max(3, Math.min(10, parseInt(e.target.value) || 5)),
                })
              }
              className="w-20 px-2 py-1 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default AbstractOptionsPanel;
