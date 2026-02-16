import { useState, useEffect, useCallback } from 'react';

interface UseSettingResult {
  enabled: boolean;
  loading: boolean;
  toggle: () => Promise<void>;
  setEnabled: (value: boolean) => void;
}

/**
 * Hook for managing a boolean setting that syncs with an API endpoint
 *
 * @param endpoint - The API endpoint for the setting (e.g., '/api/admin/settings/auto-digest')
 * @returns Object containing state and handlers for the setting
 *
 * @example
 * const autoDigest = useSetting('/api/admin/settings/auto-digest');
 *
 * // In JSX:
 * <button
 *   onClick={autoDigest.toggle}
 *   disabled={autoDigest.loading}
 * >
 *   {autoDigest.loading ? <Spinner /> : autoDigest.enabled ? 'On' : 'Off'}
 * </button>
 */
export function useSetting(endpoint: string): UseSettingResult {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);

  // Fetch setting on mount
  useEffect(() => {
    const fetchSetting = async () => {
      try {
        const response = await fetch(endpoint, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
        if (response.ok) {
          const data = await response.json();
          setEnabled(data.enabled);
        }
      } catch (err) {
        console.error(`Failed to fetch setting from ${endpoint}:`, err);
      }
    };
    fetchSetting();
  }, [endpoint]);

  // Toggle the setting
  const toggle = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ enabled: !enabled }),
      });
      if (response.ok) {
        setEnabled(!enabled);
      }
    } catch (err) {
      console.error(`Failed to toggle setting at ${endpoint}:`, err);
    } finally {
      setLoading(false);
    }
  }, [endpoint, enabled]);

  return {
    enabled,
    loading,
    toggle,
    setEnabled,
  };
}

export default useSetting;
