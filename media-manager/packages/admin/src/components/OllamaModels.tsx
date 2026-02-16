import { useEffect, useState, useRef } from 'react';

interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details: {
    format: string;
    family: string;
    families: string[] | null;
    parameter_size: string;
    quantization_level: string;
  };
}

interface RunningModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  expires_at: string;
  size_vram: number;
}

interface ModelSettings {
  visionModel: string;
  textModel: string;
  contentSafetyModel: string;
}

interface PullProgress {
  type: 'progress' | 'complete' | 'error';
  status?: string;
  digest?: string;
  total?: number;
  completed?: number;
  percent?: number;
  message?: string;
}

interface OllamaModelsProps {
  authHeaders: Record<string, string>;
}

interface JoyCaptionHealth {
  healthy: boolean;
  baseUrl: string;
  model: string;
  status?: string;
  error?: string;
}

interface JoyTagHealth {
  status: string;
  modelLoaded: boolean;
  gpuAvailable: boolean;
  provider?: string;
  tagCount: number;
}

interface JoyTagSettings {
  enabled: boolean;
  threshold: number;
  topK: number;
  batchSize: number;
}

interface WhisperHealth {
  healthy: boolean;
  baseUrl: string;
  model?: string;
  device?: string;
  error?: string;
}

interface FaceRecognitionHealth {
  healthy: boolean;
  baseUrl: string;
  gpuAvailable?: boolean;
  error?: string;
}

interface YoloDetectionHealth {
  healthy: boolean;
  baseUrl: string;
  model?: string;
  device?: string;
  error?: string;
}

interface SceneDetectionHealth {
  healthy: boolean;
  baseUrl: string;
  status?: string;
  error?: string;
}

export function OllamaModels({ authHeaders }: OllamaModelsProps) {
  // Health state
  const [health, setHealth] = useState<{ healthy: boolean; error?: string } | null>(null);
  const [joycaptionHealth, setJoycaptionHealth] = useState<JoyCaptionHealth | null>(null);
  const [joytagHealth, setJoytagHealth] = useState<JoyTagHealth | null>(null);
  const [whisperHealth, setWhisperHealth] = useState<WhisperHealth | null>(null);
  const [faceRecognitionHealth, setFaceRecognitionHealth] = useState<FaceRecognitionHealth | null>(null);
  const [yoloDetectionHealth, setYoloDetectionHealth] = useState<YoloDetectionHealth | null>(null);
  const [sceneDetectionHealth, setSceneDetectionHealth] = useState<SceneDetectionHealth | null>(null);

  // JoyTag settings state
  const [joytagSettings, setJoytagSettings] = useState<JoyTagSettings>({
    enabled: false,
    threshold: 0.35,
    topK: 50,
    batchSize: 8,
  });
  const [joytagSettingsLoading, setJoytagSettingsLoading] = useState(false);
  const [joytagSettingsSaved, setJoytagSettingsSaved] = useState(false);

  // Models state
  const [installedModels, setInstalledModels] = useState<OllamaModel[]>([]);
  const [runningModels, setRunningModels] = useState<RunningModel[]>([]);
  const [loading, setLoading] = useState(true);

  // Settings state
  const [settings, setSettings] = useState<ModelSettings>({
    visionModel: '',
    textModel: '',
    contentSafetyModel: '',
  });
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Pull state
  const [pullInput, setPullInput] = useState('');
  const [isPulling, setIsPulling] = useState(false);
  const [pullProgress, setPullProgress] = useState<PullProgress | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Action state
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load data on mount
  useEffect(() => {
    loadData();

    // Refresh running models every 10s
    const interval = setInterval(() => {
      loadRunningModels();
    }, 10000);

    return () => {
      clearInterval(interval);
      eventSourceRef.current?.close();
    };
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        loadHealth(),
        loadJoycaptionHealth(),
        loadJoytagHealth(),
        loadWhisperHealth(),
        loadFaceRecognitionHealth(),
        loadYoloDetectionHealth(),
        loadSceneDetectionHealth(),
        loadInstalledModels(),
        loadRunningModels(),
        loadSettings(),
        loadJoytagSettings(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadHealth = async () => {
    try {
      const res = await fetch('/api/ollama/health', { headers: authHeaders });
      const data = await res.json();
      setHealth(data);
    } catch {
      setHealth({ healthy: false, error: 'Connection failed' });
    }
  };

  const loadJoycaptionHealth = async () => {
    try {
      const res = await fetch('/api/ollama/joycaption/health', { headers: authHeaders });
      const data = await res.json();
      setJoycaptionHealth(data);
    } catch {
      setJoycaptionHealth({ healthy: false, baseUrl: '', model: '', error: 'Connection failed' });
    }
  };

  const loadJoytagHealth = async () => {
    try {
      const res = await fetch('/api/ollama/joytag/health', { headers: authHeaders });
      const data = await res.json();
      setJoytagHealth(data);
    } catch {
      setJoytagHealth(null);
    }
  };

  const loadWhisperHealth = async () => {
    try {
      const res = await fetch('/api/ollama/whisper/health', { headers: authHeaders });
      const data = await res.json();
      setWhisperHealth(data);
    } catch {
      setWhisperHealth({ healthy: false, baseUrl: '', error: 'Connection failed' });
    }
  };

  const loadFaceRecognitionHealth = async () => {
    try {
      const res = await fetch('/api/ollama/face-recognition/health', { headers: authHeaders });
      const data = await res.json();
      setFaceRecognitionHealth(data);
    } catch {
      setFaceRecognitionHealth({ healthy: false, baseUrl: '', error: 'Connection failed' });
    }
  };

  const loadYoloDetectionHealth = async () => {
    try {
      const res = await fetch('/api/ollama/yolo-detection/health', { headers: authHeaders });
      const data = await res.json();
      setYoloDetectionHealth(data);
    } catch {
      setYoloDetectionHealth({ healthy: false, baseUrl: '', error: 'Connection failed' });
    }
  };

  const loadSceneDetectionHealth = async () => {
    try {
      const res = await fetch('/api/ollama/scene-detection/health', { headers: authHeaders });
      const data = await res.json();
      setSceneDetectionHealth(data);
    } catch {
      setSceneDetectionHealth({ healthy: false, baseUrl: '', error: 'Connection failed' });
    }
  };

  const loadJoytagSettings = async () => {
    try {
      const res = await fetch('/api/ollama/joytag/settings', { headers: authHeaders });
      const data = await res.json();
      setJoytagSettings(data);
    } catch {
      // Use defaults
    }
  };

  const saveJoytagSettings = async () => {
    setJoytagSettingsLoading(true);
    try {
      const res = await fetch('/api/ollama/joytag/settings', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(joytagSettings),
      });
      if (!res.ok) throw new Error('Failed to save JoyTag settings');
      setJoytagSettingsSaved(true);
      setTimeout(() => setJoytagSettingsSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save JoyTag settings');
    } finally {
      setJoytagSettingsLoading(false);
    }
  };

  const loadInstalledModels = async () => {
    try {
      const res = await fetch('/api/ollama/models', { headers: authHeaders });
      const data = await res.json();
      setInstalledModels(data.models || []);
    } catch {
      setInstalledModels([]);
    }
  };

  const loadRunningModels = async () => {
    try {
      const res = await fetch('/api/ollama/running', { headers: authHeaders });
      const data = await res.json();
      setRunningModels(data.models || []);
    } catch {
      setRunningModels([]);
    }
  };

  const loadSettings = async () => {
    try {
      const res = await fetch('/api/ollama/settings', { headers: authHeaders });
      const data = await res.json();
      setSettings(data);
    } catch {
      // Use defaults
    }
  };

  const saveSettings = async () => {
    setSettingsLoading(true);
    try {
      const res = await fetch('/api/ollama/settings', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error('Failed to save settings');
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSettingsLoading(false);
    }
  };

  const pullModel = async () => {
    if (!pullInput.trim() || isPulling) return;

    setIsPulling(true);
    setPullProgress(null);
    setError(null);

    try {
      // Start pull
      const res = await fetch('/api/ollama/models/pull', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: pullInput.trim() }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to start pull');
      }

      const { operationId } = await res.json();

      // Connect to SSE stream
      eventSourceRef.current?.close();
      const eventSource = new EventSource(`/api/ollama/models/pull/${operationId}/stream`);
      eventSourceRef.current = eventSource;

      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as PullProgress;
          setPullProgress(data);

          if (data.type === 'complete') {
            eventSource.close();
            setIsPulling(false);
            setPullInput('');
            loadInstalledModels();
            setTimeout(() => setPullProgress(null), 3000);
          } else if (data.type === 'error') {
            eventSource.close();
            setIsPulling(false);
            setError(data.message || 'Pull failed');
          }
        } catch {
          // Ignore parse errors
        }
      };

      eventSource.onerror = () => {
        eventSource.close();
        setIsPulling(false);
        setError('Connection to pull stream lost');
      };
    } catch (err) {
      setIsPulling(false);
      setError(err instanceof Error ? err.message : 'Failed to pull model');
    }
  };

  const deleteModel = async (name: string) => {
    setActionLoading(name);
    setError(null);
    try {
      const res = await fetch(`/api/ollama/models/${encodeURIComponent(name)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to delete model');
      }
      await loadInstalledModels();
      await loadRunningModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete model');
    } finally {
      setActionLoading(null);
      setDeleteConfirm(null);
    }
  };

  const loadModel = async (name: string) => {
    setActionLoading(name);
    setError(null);
    try {
      const res = await fetch(`/api/ollama/models/${encodeURIComponent(name)}/load`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keep_alive: '10m' }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to load model');
      }
      await loadRunningModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model');
    } finally {
      setActionLoading(null);
    }
  };

  const unloadModel = async (name: string) => {
    setActionLoading(name);
    setError(null);
    try {
      const res = await fetch(`/api/ollama/models/${encodeURIComponent(name)}/unload`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to unload model');
      }
      await loadRunningModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unload model');
    } finally {
      setActionLoading(null);
    }
  };

  const formatSize = (bytes: number): string => {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
    return `${(bytes / 1e3).toFixed(1)} KB`;
  };

  const formatTimeRemaining = (expiresAt: string): string => {
    const expires = new Date(expiresAt).getTime();
    const now = Date.now();
    const remaining = Math.max(0, expires - now);
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  };

  const isModelRunning = (name: string): boolean => {
    return runningModels.some((m) => m.name === name);
  };

  const isModelAssigned = (name: string): string[] => {
    const assignments: string[] = [];
    if (settings.visionModel === name) assignments.push('Vision');
    if (settings.textModel === name) assignments.push('Text');
    if (settings.contentSafetyModel === name) assignments.push('Safety');
    return assignments;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Refresh */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">AI Models</h3>
        <div className="flex items-center gap-3">
          <a
            href="https://ollama.com/library"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            Browse Models
          </a>
          <button
            onClick={loadData}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
            title="Refresh"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Service Health Status */}
      <div className="bg-gray-800 rounded-lg p-4">
        <h4 className="text-sm font-medium text-gray-300 mb-3">Service Health</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* Ollama Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${health?.healthy ? 'bg-green-500' : 'bg-red-500'}`}
              />
              <div>
                <p className="font-medium text-sm">Ollama</p>
                <p className="text-xs text-gray-400">
                  {health?.healthy ? 'Connected' : health?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">Text & Vision</span>
          </div>

          {/* JoyCaption Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${joycaptionHealth?.healthy ? 'bg-green-500' : 'bg-yellow-500'}`}
              />
              <div>
                <p className="font-medium text-sm">JoyCaption</p>
                <p className="text-xs text-gray-400">
                  {joycaptionHealth?.healthy
                    ? `Status: ${joycaptionHealth.status || 'ok'}`
                    : joycaptionHealth?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">VLM</span>
          </div>

          {/* JoyTag Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  joytagHealth?.modelLoaded ? 'bg-green-500' : 'bg-yellow-500'
                }`}
              />
              <div>
                <p className="font-medium text-sm">JoyTag</p>
                <p className="text-xs text-gray-400">
                  {joytagHealth?.modelLoaded
                    ? `${joytagHealth.tagCount.toLocaleString()} tags`
                    : 'Disconnected'}
                </p>
              </div>
            </div>
            <span className={`text-xs ${joytagHealth?.gpuAvailable ? 'text-green-400' : 'text-yellow-400'}`}>
              {joytagHealth?.gpuAvailable ? 'GPU' : 'CPU'}
            </span>
          </div>

          {/* Whisper Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${whisperHealth?.healthy ? 'bg-green-500' : 'bg-yellow-500'}`}
              />
              <div>
                <p className="font-medium text-sm">Whisper</p>
                <p className="text-xs text-gray-400">
                  {whisperHealth?.healthy
                    ? `${whisperHealth.model || 'base'}`
                    : whisperHealth?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">Transcription</span>
          </div>

          {/* Face Recognition Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${faceRecognitionHealth?.healthy ? 'bg-green-500' : 'bg-yellow-500'}`}
              />
              <div>
                <p className="font-medium text-sm">Face Recognition</p>
                <p className="text-xs text-gray-400">
                  {faceRecognitionHealth?.healthy
                    ? 'InsightFace ONNX'
                    : faceRecognitionHealth?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className={`text-xs ${faceRecognitionHealth?.gpuAvailable ? 'text-green-400' : 'text-yellow-400'}`}>
              {faceRecognitionHealth?.gpuAvailable ? 'GPU' : 'CPU'}
            </span>
          </div>

          {/* YOLO Detection Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${yoloDetectionHealth?.healthy ? 'bg-green-500' : 'bg-yellow-500'}`}
              />
              <div>
                <p className="font-medium text-sm">YOLO Detection</p>
                <p className="text-xs text-gray-400">
                  {yoloDetectionHealth?.healthy
                    ? `${yoloDetectionHealth.model || 'yolo11s'}`
                    : yoloDetectionHealth?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">Person Count</span>
          </div>

          {/* Scene Detection Health */}
          <div className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg">
            <div className="flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${sceneDetectionHealth?.healthy ? 'bg-green-500' : 'bg-yellow-500'}`}
              />
              <div>
                <p className="font-medium text-sm">Scene Detection</p>
                <p className="text-xs text-gray-400">
                  {sceneDetectionHealth?.healthy
                    ? 'PySceneDetect'
                    : sceneDetectionHealth?.error || 'Disconnected'}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">Boundaries</span>
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-500">
        System offloads and reloads models and containers for model deployment based on GPU capacity and need. Indicators of "Disconnected or loading" are normal status messages. See logs of different jobs for more debugging.
        </p>
      </div>

      {/* JoyTag Settings */}
      <div className="bg-gray-800 rounded-lg p-4">
        <h4 className="text-sm font-medium text-gray-300 mb-3 flex items-center gap-2">
          JoyTag Settings
          <span className={`px-1.5 py-0.5 text-[10px] rounded ${joytagSettings.enabled ? 'bg-green-500/20 text-green-400' : 'bg-gray-600 text-gray-400'}`}>
            {joytagSettings.enabled ? 'ENABLED' : 'DISABLED'}
          </span>
        </h4>
        <div className="space-y-4">
          {/* Enable Toggle */}
          <div className="flex items-center justify-between">
            <div>
              <label className="text-sm text-gray-300">Enable JoyTag</label>
              <p className="text-xs text-gray-500">Run JoyTag visual tagging during digest analysis</p>
            </div>
            <button
              onClick={() => setJoytagSettings({ ...joytagSettings, enabled: !joytagSettings.enabled })}
              className={`w-12 h-6 rounded-full transition-colors ${
                joytagSettings.enabled ? 'bg-green-500' : 'bg-gray-600'
              }`}
            >
              <span
                className={`block w-5 h-5 bg-white rounded-full shadow transition-transform ${
                  joytagSettings.enabled ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* Threshold Slider */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm text-gray-300">Confidence Threshold</label>
              <span className="text-sm text-purple-400 font-mono">{joytagSettings.threshold.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="0.9"
              step="0.05"
              value={joytagSettings.threshold}
              onChange={(e) => setJoytagSettings({ ...joytagSettings, threshold: parseFloat(e.target.value) })}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Minimum confidence to include a tag (lower = more tags, higher = only confident)
            </p>
          </div>

          {/* Top-K Slider */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm text-gray-300">Max Tags Per Frame (Top-K)</label>
              <span className="text-sm text-purple-400 font-mono">{joytagSettings.topK}</span>
            </div>
            <input
              type="range"
              min="10"
              max="100"
              step="5"
              value={joytagSettings.topK}
              onChange={(e) => setJoytagSettings({ ...joytagSettings, topK: parseInt(e.target.value) })}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Maximum number of tags to return per frame
            </p>
          </div>

          {/* Save Button */}
          <div className="flex items-center justify-end gap-2 pt-2">
            {joytagSettingsSaved && (
              <span className="text-sm text-green-400">Settings saved!</span>
            )}
            <button
              onClick={saveJoytagSettings}
              disabled={joytagSettingsLoading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-lg text-sm font-medium transition-colors"
            >
              {joytagSettingsLoading ? 'Saving...' : 'Save JoyTag Settings'}
            </button>
          </div>
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="p-3 bg-red-900/30 border border-red-700 rounded-lg text-red-300 text-sm">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-2 text-red-400 hover:text-red-300"
          >
            ×
          </button>
        </div>
      )}

      {/* Model Assignments */}
      <div className="bg-gray-800 rounded-lg p-4">
        <h4 className="text-sm font-medium text-gray-300 mb-3">Model Assignments</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Digest Vision Model</label>
            <select
              value={settings.visionModel}
              onChange={(e) => setSettings({ ...settings, visionModel: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-sm focus:outline-none focus:border-purple-500"
            >
              <option value="">Select model...</option>
              {installedModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Digest Text Model</label>
            <select
              value={settings.textModel}
              onChange={(e) => setSettings({ ...settings, textModel: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-sm focus:outline-none focus:border-purple-500"
            >
              <option value="">Select model...</option>
              {installedModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Content Safety Model</label>
            <select
              value={settings.contentSafetyModel}
              onChange={(e) => setSettings({ ...settings, contentSafetyModel: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-sm focus:outline-none focus:border-purple-500"
            >
              <option value="">Select model...</option>
              {installedModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">
          {settingsSaved && (
            <span className="text-sm text-green-400">Settings saved!</span>
          )}
          <button
            onClick={saveSettings}
            disabled={settingsLoading}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-lg text-sm font-medium transition-colors"
          >
            {settingsLoading ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {/* Pull New Model */}
      <div className="bg-gray-800 rounded-lg p-4">
        <h4 className="text-sm font-medium text-gray-300 mb-3">Pull New Model</h4>
        <div className="flex gap-2">
          <input
            type="text"
            value={pullInput}
            onChange={(e) => setPullInput(e.target.value)}
            placeholder="e.g., llama3.2:1b, qwen2.5:7b"
            disabled={isPulling}
            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-sm focus:outline-none focus:border-purple-500 disabled:opacity-50"
            onKeyDown={(e) => e.key === 'Enter' && pullModel()}
          />
          <button
            onClick={pullModel}
            disabled={isPulling || !pullInput.trim()}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 rounded-lg text-sm font-medium transition-colors"
          >
            {isPulling ? 'Pulling...' : 'Pull'}
          </button>
        </div>

        {/* Pull Progress */}
        {pullProgress && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
              <span>{pullProgress.status}</span>
              {pullProgress.percent !== undefined && <span>{pullProgress.percent}%</span>}
            </div>
            {pullProgress.percent !== undefined && (
              <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    pullProgress.type === 'complete'
                      ? 'bg-green-500'
                      : pullProgress.type === 'error'
                      ? 'bg-red-500'
                      : 'bg-blue-500'
                  }`}
                  style={{ width: `${pullProgress.percent}%` }}
                />
              </div>
            )}
            {pullProgress.digest && (
              <p className="text-xs text-gray-500 mt-1 truncate">
                {pullProgress.digest}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Running Models (VRAM) */}
      {runningModels.length > 0 && (
        <div className="bg-gray-800 rounded-lg p-4">
          <h4 className="text-sm font-medium text-gray-300 mb-3">
            Loaded Models ({runningModels.length})
          </h4>
          <div className="space-y-2">
            {runningModels.map((model) => (
              <div
                key={model.name}
                className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg"
              >
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">{model.name}</p>
                  <p className="text-xs text-gray-400">
                    VRAM: {formatSize(model.size_vram)} · Expires: {formatTimeRemaining(model.expires_at)}
                  </p>
                </div>
                <button
                  onClick={() => unloadModel(model.name)}
                  disabled={actionLoading === model.name}
                  className="px-3 py-1 bg-yellow-600/20 text-yellow-400 hover:bg-yellow-600/30 disabled:opacity-50 rounded text-xs font-medium transition-colors"
                >
                  {actionLoading === model.name ? '...' : 'Unload'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Installed Models */}
      <div className="bg-gray-800 rounded-lg p-4">
        <h4 className="text-sm font-medium text-gray-300 mb-3">
          Installed Models ({installedModels.length})
        </h4>
        {installedModels.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4">
            No models installed. Pull a model to get started.
          </p>
        ) : (
          <div className="space-y-2">
            {installedModels.map((model) => {
              const running = isModelRunning(model.name);
              const assignments = isModelAssigned(model.name);

              return (
                <div
                  key={model.name}
                  className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm truncate">{model.name}</p>
                      {running && (
                        <span className="px-1.5 py-0.5 bg-green-500/20 text-green-400 text-[10px] rounded">
                          LOADED
                        </span>
                      )}
                      {assignments.map((a) => (
                        <span
                          key={a}
                          className="px-1.5 py-0.5 bg-purple-500/20 text-purple-400 text-[10px] rounded"
                        >
                          {a}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-gray-400">
                      {formatSize(model.size)} · {model.details.family} · {model.details.quantization_level}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {!running && (
                      <button
                        onClick={() => loadModel(model.name)}
                        disabled={actionLoading === model.name}
                        className="px-3 py-1 bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 disabled:opacity-50 rounded text-xs font-medium transition-colors"
                      >
                        {actionLoading === model.name ? '...' : 'Load'}
                      </button>
                    )}
                    {deleteConfirm === model.name ? (
                      <div className="flex gap-1">
                        <button
                          onClick={() => deleteModel(model.name)}
                          disabled={actionLoading === model.name}
                          className="px-2 py-1 bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 rounded text-xs font-medium transition-colors"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setDeleteConfirm(null)}
                          className="px-2 py-1 bg-gray-600 text-white hover:bg-gray-500 rounded text-xs font-medium transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setDeleteConfirm(model.name)}
                        disabled={running || actionLoading === model.name}
                        className="px-3 py-1 bg-red-600/20 text-red-400 hover:bg-red-600/30 disabled:opacity-50 disabled:cursor-not-allowed rounded text-xs font-medium transition-colors"
                        title={running ? 'Unload model first' : 'Delete model'}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
