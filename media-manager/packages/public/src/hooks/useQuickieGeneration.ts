import { useState, useCallback, useRef, useEffect } from 'react';
import { useApi } from './useApi';
import type {
  QuickieCooldownResponse,
  QuickieGenerateResponse,
  QuickieGenerationProgress,
} from '../types';

export function useQuickieGeneration() {
  const { get, post } = useApi();
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<QuickieGenerationProgress | null>(null);
  const [cooldown, setCooldown] = useState<QuickieCooldownResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatingReactionId, setGeneratingReactionId] = useState<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Clean up EventSource on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  // Fetch cooldown status
  const checkCooldown = useCallback(async () => {
    try {
      const response = await get<QuickieCooldownResponse>('/api/quickies/cooldown');
      setCooldown(response);
      return response;
    } catch (err) {
      // If not authorized, feature is not available
      setCooldown({ canGenerate: false, reason: 'Feature not available' });
      return null;
    }
  }, [get]);

  // Generate quickie
  const generateQuickie = useCallback(async (reactionId: number): Promise<QuickieGenerateResponse | null> => {
    setGenerating(true);
    setError(null);
    setGeneratingReactionId(reactionId);
    setProgress({ stage: 'pending', percent: 0, message: 'Starting...' });

    try {
      const response = await post<QuickieGenerateResponse>('/api/quickies/generate', { reactionId });

      // Subscribe to job progress via SSE (using quickies-specific endpoint)
      const token = localStorage.getItem('accessToken');
      const eventSource = new EventSource(`/api/quickies/jobs/${response.jobId}/stream?token=${token}`);
      eventSourceRef.current = eventSource;

      return new Promise((resolve, reject) => {
        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);

            switch (data.type) {
              case 'existing_log':
                // Parse the last line for status
                if (data.data) {
                  const lines = data.data.split('\n').filter((l: string) => l.trim());
                  if (lines.length > 0) {
                    const lastLine = lines[lines.length - 1];
                    setProgress(prev => ({
                      ...prev!,
                      message: lastLine,
                    }));
                  }
                }
                break;

              case 'log':
                // Update message with latest log
                if (data.data) {
                  setProgress(prev => ({
                    ...prev!,
                    message: data.data,
                  }));
                }
                break;

              case 'progress':
                setProgress(prev => ({
                  ...prev!,
                  stage: data.progress < 80 ? 'extracting' : 'saving',
                  percent: data.progress,
                }));
                break;

              case 'status':
                if (data.status === 'completed') {
                  setProgress({ stage: 'completed', percent: 100, message: 'Quickie created!' });
                  eventSource.close();
                  eventSourceRef.current = null;
                  setGenerating(false);
                  setGeneratingReactionId(null);
                  checkCooldown(); // Refresh cooldown
                  resolve(response);
                } else if (data.status === 'failed') {
                  const errorMsg = data.error || 'Generation failed';
                  setProgress({ stage: 'failed', percent: 0, message: errorMsg });
                  setError(errorMsg);
                  eventSource.close();
                  eventSourceRef.current = null;
                  setGenerating(false);
                  setGeneratingReactionId(null);
                  reject(new Error(errorMsg));
                }
                break;
            }
          } catch {
            // Ignore parse errors
          }
        };

        eventSource.onerror = () => {
          eventSource.close();
          eventSourceRef.current = null;
          // Don't set error if we're already done
          if (generating) {
            setError('Connection lost. Check job status in admin panel.');
            setGenerating(false);
            setGeneratingReactionId(null);
          }
        };
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to generate quickie';
      setError(errorMsg);
      setProgress({ stage: 'failed', percent: 0, message: errorMsg });
      setGenerating(false);
      setGeneratingReactionId(null);
      return null;
    }
  }, [post, checkCooldown, generating]);

  // Clear error
  const clearError = useCallback(() => {
    setError(null);
    setProgress(null);
  }, []);

  return {
    generateQuickie,
    checkCooldown,
    generating,
    generatingReactionId,
    progress,
    cooldown,
    error,
    clearError,
  };
}
