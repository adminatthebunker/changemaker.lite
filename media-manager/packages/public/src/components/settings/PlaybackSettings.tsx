import { useState, useEffect } from 'react';
import { useSFWMode } from '../../contexts/SFWContext';

export function PlaybackSettings() {
  const { sfwMode, toggleSFWMode } = useSFWMode();

  // Load settings from localStorage
  const [autoplay, setAutoplay] = useState(() => {
    return localStorage.getItem('playback_autoplay') !== 'false';
  });

  const [defaultQuality, setDefaultQuality] = useState(() => {
    return localStorage.getItem('playback_quality') || 'auto';
  });

  const [defaultVolume, setDefaultVolume] = useState(() => {
    const saved = localStorage.getItem('playback_volume');
    return saved ? parseInt(saved, 10) : 100;
  });

  // Persist settings
  useEffect(() => {
    localStorage.setItem('playback_autoplay', String(autoplay));
  }, [autoplay]);

  useEffect(() => {
    localStorage.setItem('playback_quality', defaultQuality);
  }, [defaultQuality]);

  useEffect(() => {
    localStorage.setItem('playback_volume', String(defaultVolume));
  }, [defaultVolume]);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-white mb-4">Playback Settings</h3>
        <p className="text-sm text-gray-400 mb-6">
          Configure how videos play and display across the site.
        </p>
      </div>

      {/* SFW Mode */}
      <div className="flex items-center justify-between p-4 bg-gray-800 rounded-lg">
        <div>
          <h4 className="font-medium text-white">SFW Mode</h4>
          <p className="text-sm text-gray-400 mt-1">
            Hide thumbnails and video previews for safe browsing in public.
          </p>
        </div>
        <button
          onClick={toggleSFWMode}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            sfwMode ? 'bg-purple-600' : 'bg-gray-600'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              sfwMode ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Autoplay */}
      <div className="flex items-center justify-between p-4 bg-gray-800 rounded-lg">
        <div>
          <h4 className="font-medium text-white">Autoplay Videos</h4>
          <p className="text-sm text-gray-400 mt-1">
            Automatically start playing videos when you open them.
          </p>
        </div>
        <button
          onClick={() => setAutoplay(!autoplay)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            autoplay ? 'bg-purple-600' : 'bg-gray-600'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              autoplay ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Default Quality */}
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="mb-3">
          <h4 className="font-medium text-white">Default Quality</h4>
          <p className="text-sm text-gray-400 mt-1">
            Preferred video quality when available.
          </p>
        </div>
        <select
          value={defaultQuality}
          onChange={(e) => setDefaultQuality(e.target.value)}
          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-purple-500"
        >
          <option value="auto">Auto (Recommended)</option>
          <option value="4K">4K</option>
          <option value="1440p">1440p</option>
          <option value="1080p">1080p</option>
          <option value="720p">720p</option>
          <option value="480p">480p</option>
        </select>
      </div>

      {/* Default Volume */}
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="font-medium text-white">Default Volume</h4>
            <p className="text-sm text-gray-400 mt-1">
              Initial volume level for videos.
            </p>
          </div>
          <span className="text-white font-medium">{defaultVolume}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={defaultVolume}
          onChange={(e) => setDefaultVolume(parseInt(e.target.value, 10))}
          className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-600"
        />
      </div>

      {/* Keyboard Shortcuts Info */}
      <div className="p-4 bg-gray-800 rounded-lg">
        <h4 className="font-medium text-white mb-3">Keyboard Shortcuts</h4>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-400">Play/Pause</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">Space</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Toggle Mute</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">M</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Seek Back 10s</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">J</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Seek Forward 10s</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">L</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Fullscreen</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">F</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">Close Player</span>
            <kbd className="px-2 py-0.5 bg-gray-700 rounded text-gray-300">Esc</kbd>
          </div>
        </div>
      </div>
    </div>
  );
}
