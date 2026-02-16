import { useState } from 'react';

export default function Fetch() {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [singleUrl, setSingleUrl] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Check if URL is a Redgifs profile
  const isRedgifsProfile = (url: string) => {
    return /redgifs\.com\/users\//i.test(url);
  };

  // Get URLs based on mode
  const getUrls = (): string[] => {
    if (mode === 'single') {
      return singleUrl.trim() ? [singleUrl.trim()] : [];
    }
    return batchUrls
      .split('\n')
      .map(u => u.trim())
      .filter(u => u.length > 0);
  };

  // Check if any URL is a Redgifs profile
  const hasRedgifsProfile = () => {
    return getUrls().some(isRedgifsProfile);
  };

  // Validate URLs
  const validateUrls = (): string | null => {
    const urls = getUrls();
    if (urls.length === 0) {
      return 'Please enter at least one URL';
    }
    for (const url of urls) {
      try {
        new URL(url);
      } catch {
        return `Invalid URL: ${url}`;
      }
    }
    return null;
  };

  const handleSubmit = async () => {
    const validationError = validateUrls();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          type: 'fetch',
          params: {
            urls: getUrls(),
            mode,
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to start fetch job');
      }

      // Redirect to jobs page to watch progress
      window.location.href = `/jobs?job=${data.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start job');
    } finally {
      setLoading(false);
    }
  };

  const urlCount = getUrls().length;

  return (
    <div className="space-y-6">
      <h2 className="text-xl md:text-2xl font-bold">Fetch Content</h2>

      {/* Mode Toggle */}
      <div className="bg-gray-800 rounded-lg p-6">
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <span className="text-sm text-gray-400">Mode:</span>
          <button
            onClick={() => setMode('single')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === 'single'
                ? 'bg-purple-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Single URL
          </button>
          <button
            onClick={() => setMode('batch')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === 'batch'
                ? 'bg-purple-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Batch Mode
          </button>
        </div>

        {/* URL Input */}
        {mode === 'single' ? (
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Video URL
            </label>
            <input
              type="url"
              value={singleUrl}
              onChange={(e) => setSingleUrl(e.target.value)}
              placeholder="https://example.com/video"
              className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
        ) : (
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Video URLs (one per line)
            </label>
            <textarea
              value={batchUrls}
              onChange={(e) => setBatchUrls(e.target.value)}
              placeholder="https://example.com/video1&#10;https://example.com/video2&#10;https://example.com/video3"
              rows={8}
              className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none font-mono text-sm"
            />
            <p className="text-xs text-gray-500 mt-2">
              {urlCount} URL{urlCount !== 1 ? 's' : ''} entered
            </p>
          </div>
        )}

        {/* Redgifs Warning */}
        {hasRedgifsProfile() && (
          <div className="mt-4 p-4 bg-yellow-900/30 border border-yellow-600/50 rounded-lg">
            <div className="flex items-start gap-3">
              <svg className="w-5 h-5 text-yellow-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div>
                <p className="text-yellow-400 font-medium">Redgifs User Profile Detected</p>
                <p className="text-yellow-300/80 text-sm mt-1">
                  Content from Redgifs user profiles will be downloaded to{' '}
                  <code className="bg-gray-700 px-1 rounded">/media/inbox/{'{creator}'}/</code>{' '}
                  and sorted by orientation (horizontal/vertical).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="mt-4 p-4 bg-red-900/30 border border-red-600/50 rounded-lg text-red-400">
            {error}
          </div>
        )}

        {/* Submit Button */}
        <div className="mt-6 flex flex-col-reverse gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-sm text-gray-500">
            Downloads will be saved to <code className="bg-gray-700 px-2 py-1 rounded">/media/inbox/</code>
          </p>
          <button
            onClick={handleSubmit}
            disabled={loading || urlCount === 0}
            className="px-6 py-3 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors flex items-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Starting...
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Fetch {urlCount > 1 ? `${urlCount} URLs` : 'Content'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Info Panel */}
      <div className="bg-gray-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-4">Supported Sites</h3>
        <p className="text-gray-400 text-sm mb-4">
          This feature uses yt-dlp, which supports thousands of video sites including:
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div className="bg-gray-700/50 rounded-lg p-3">
            <span className="text-purple-400">Redgifs</span>
            <p className="text-gray-500 text-xs mt-1">User profiles auto-sorted</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-3">
            <span className="text-gray-300">Twitter/X</span>
            <p className="text-gray-500 text-xs mt-1">Public videos</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-3">
            <span className="text-gray-300">Reddit</span>
            <p className="text-gray-500 text-xs mt-1">v.redd.it links</p>
          </div>
          <div className="bg-gray-700/50 rounded-lg p-3">
            <span className="text-gray-300">And more...</span>
            <p className="text-gray-500 text-xs mt-1">1000+ sites</p>
          </div>
        </div>
        <p className="text-gray-500 text-xs mt-4">
          Note: Only public URLs are supported. No cookies or authentication.
        </p>
      </div>
    </div>
  );
}
