import { createContext, useContext, useState, useCallback, useRef, ReactNode } from 'react';
import { useToast } from './ToastContext';

type CurrentPhase = 'organize' | 'publish_clips' | 'publish_scenes' | 'publish_videos' | 'scans' | null;

interface OrganizePublishOptions {
  runOrganize: boolean;
  publishClips: boolean;
  publishScenes: boolean;
  publishVideos: boolean;
  runScansAfter: boolean;
  destructive: boolean;
  includePreviouslyPublished: boolean;
  excludeShortVideos: boolean;
  deleteShortVideos: boolean;
}

interface Results {
  organize: { success: boolean; error: string | null };
  clips: { curated: number; quickies: number; videos: number; failed: number };
  scenes: { quickies: number; videos: number; failed: number };
  videos: { published: number; failed: number };
  scans: { library: boolean; public: boolean };
  shortVideos?: { skipped: number; deleted: number };
}

interface FileResult {
  filename: string;
  category?: string;
  success: boolean;
  error?: string;
}

interface OrganizePublishState {
  phase: 'idle' | 'running' | 'complete';
  currentPhase: CurrentPhase;
  phaseMessage: string;
  progress: { current: number; total: number; file: string };
  results: Results | null;
  fileResults: FileResult[];
  error: string | null;
}

interface OrganizePublishContextType extends OrganizePublishState {
  startJob: (options: OrganizePublishOptions) => Promise<void>;
  clearState: () => void;
}

const OrganizePublishContext = createContext<OrganizePublishContextType | null>(null);

const initialState: OrganizePublishState = {
  phase: 'idle',
  currentPhase: null,
  phaseMessage: '',
  progress: { current: 0, total: 0, file: '' },
  results: null,
  fileResults: [],
  error: null,
};

export function OrganizePublishProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OrganizePublishState>(initialState);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { success, error: toastError } = useToast();

  const handleSSEEvent = useCallback((data: Record<string, unknown>) => {
    switch (data.type) {
      case 'start':
        break;

      case 'phase_start':
        setState(prev => ({
          ...prev,
          currentPhase: data.phase as CurrentPhase,
          phaseMessage: data.message as string,
          progress: { current: 0, total: 0, file: '' },
        }));
        break;

      case 'progress':
        setState(prev => ({
          ...prev,
          progress: {
            current: data.current as number,
            total: data.total as number,
            file: data.file as string,
          },
        }));
        break;

      case 'file_complete':
        setState(prev => ({
          ...prev,
          fileResults: [...prev.fileResults, {
            filename: data.filename as string,
            category: data.category as string,
            success: true,
          }],
        }));
        break;

      case 'file_error':
        setState(prev => ({
          ...prev,
          fileResults: [...prev.fileResults, {
            filename: data.filename as string,
            category: data.category as string,
            success: false,
            error: data.error as string,
          }],
        }));
        break;

      case 'file_skipped':
        setState(prev => ({
          ...prev,
          fileResults: [...prev.fileResults, {
            filename: data.filename as string,
            success: false,
            error: data.reason as string,
          }],
        }));
        break;

      case 'file_deleted':
        setState(prev => ({
          ...prev,
          fileResults: [...prev.fileResults, {
            filename: data.filename as string,
            success: true,
            error: `Deleted: ${data.reason as string}`,
          }],
        }));
        break;

      case 'phase_complete':
        break;

      case 'complete':
        setState(prev => ({
          ...prev,
          results: data.results as Results,
          phase: 'complete',
        }));
        success('Organize & Publish completed!');
        break;

      case 'error':
        setState(prev => ({
          ...prev,
          error: data.message as string,
          phase: 'complete',
        }));
        toastError(`Organize & Publish failed: ${data.message}`);
        break;
    }
  }, [success, toastError]);

  const startJob = useCallback(async (options: OrganizePublishOptions) => {
    // Abort any existing job
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new abort controller
    abortControllerRef.current = new AbortController();

    // Reset state
    setState({
      ...initialState,
      phase: 'running',
      fileResults: [],
    });

    try {
      const response = await fetch('/api/admin/inbox/organize-publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ options }),
        signal: abortControllerRef.current.signal,
      });

      if (!response.ok) {
        throw new Error('Failed to start operation');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('No response body');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              handleSSEEvent(data);
            } catch (e) {
              console.error('Failed to parse SSE:', e);
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        // Job was cancelled, don't update state
        return;
      }
      console.error('Operation failed:', err);
      setState(prev => ({
        ...prev,
        phase: 'complete',
        error: err instanceof Error ? err.message : 'Unknown error',
      }));
      toastError('Organize & Publish failed');
    }
  }, [handleSSEEvent, toastError]);

  const clearState = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setState(initialState);
  }, []);

  return (
    <OrganizePublishContext.Provider value={{ ...state, startJob, clearState }}>
      {children}
    </OrganizePublishContext.Provider>
  );
}

export function useOrganizePublish() {
  const context = useContext(OrganizePublishContext);
  if (!context) {
    throw new Error('useOrganizePublish must be used within an OrganizePublishProvider');
  }
  return context;
}
