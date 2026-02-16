import { useState, useEffect, useRef, useCallback } from 'react';
import { getAuthHeaders } from '../utils/api';

interface AutoScanSettings {
  autoScanEnabled: boolean;
  autoScanTime: string;
  nextScheduledRun: Date | null;
  autoScanLoading: boolean;
  handleAutoScanToggle: () => Promise<void>;
  handleAutoScanTimeChange: (time: string) => void;
}

/**
 * Hook for managing auto-scan settings with debounced time updates
 *
 * @param endpoint - The API endpoint for auto-scan settings (e.g., '/api/admin/settings/auto-scan')
 * @returns Object containing state and handlers for auto-scan functionality
 *
 * @example
 * const autoScan = useAutoScanSettings('/api/admin/settings/auto-scan');
 * // Use: autoScan.autoScanEnabled, autoScan.handleAutoScanToggle(), etc.
 */
export function useAutoScanSettings(endpoint: string): AutoScanSettings {
  const [autoScanEnabled, setAutoScanEnabled] = useState(false);
  const [autoScanTime, setAutoScanTime] = useState('03:00');
  const [nextScheduledRun, setNextScheduledRun] = useState<Date | null>(null);
  const [autoScanLoading, setAutoScanLoading] = useState(false);
  const autoScanTimeoutRef = useRef<number | null>(null);

  // Fetch auto-scan settings on mount
  useEffect(() => {
    const fetchAutoScanSettings = async () => {
      try {
        const res = await fetch(endpoint, { headers: getAuthHeaders() });
        if (res.ok) {
          const data = await res.json();
          setAutoScanEnabled(data.enabled);
          setAutoScanTime(data.time || '03:00');
          setNextScheduledRun(data.nextScheduledRun ? new Date(data.nextScheduledRun) : null);
        }
      } catch (err) {
        console.error('Failed to fetch auto-scan settings:', err);
      }
    };

    fetchAutoScanSettings();
  }, [endpoint]);

  // Toggle auto-scan enabled/disabled
  const handleAutoScanToggle = useCallback(async () => {
    setAutoScanLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled: !autoScanEnabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setAutoScanEnabled(data.enabled);
        setNextScheduledRun(data.nextScheduledRun ? new Date(data.nextScheduledRun) : null);
      }
    } catch (err) {
      console.error('Failed to update auto-scan settings:', err);
    } finally {
      setAutoScanLoading(false);
    }
  }, [endpoint, autoScanEnabled]);

  // Update auto-scan time (debounced)
  const handleAutoScanTimeChange = useCallback((time: string) => {
    setAutoScanTime(time);

    // Clear existing debounce timeout
    if (autoScanTimeoutRef.current) {
      clearTimeout(autoScanTimeoutRef.current);
    }

    // Debounce the API call
    autoScanTimeoutRef.current = window.setTimeout(async () => {
      setAutoScanLoading(true);
      try {
        const token = localStorage.getItem('accessToken');
        const res = await fetch(endpoint, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ time }),
        });
        if (res.ok) {
          const data = await res.json();
          setNextScheduledRun(data.nextScheduledRun ? new Date(data.nextScheduledRun) : null);
        }
      } catch (err) {
        console.error('Failed to update auto-scan time:', err);
      } finally {
        setAutoScanLoading(false);
      }
    }, 500);
  }, [endpoint]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (autoScanTimeoutRef.current) {
        clearTimeout(autoScanTimeoutRef.current);
      }
    };
  }, []);

  return {
    autoScanEnabled,
    autoScanTime,
    nextScheduledRun,
    autoScanLoading,
    handleAutoScanToggle,
    handleAutoScanTimeChange,
  };
}
