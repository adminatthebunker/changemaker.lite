import { useState, useEffect, useRef } from 'react';

const DEVICE_ID_KEY = 'media-gallery-device-id';

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getOrCreateDeviceId(): { id: string; isNew: boolean } {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  let isNew = false;

  if (!id) {
    id = generateUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
    isNew = true;
  }

  return { id, isNew };
}

export function useDeviceId() {
  // Initialize synchronously from localStorage
  const [{ id: deviceId, isNew }] = useState(() => getOrCreateDeviceId());
  const sessionRegistered = useRef(false);

  useEffect(() => {
    // Register session with API (only once)
    if (!sessionRegistered.current && deviceId) {
      sessionRegistered.current = true;
      fetch('/api/public/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId }),
      }).catch(console.error);
    }
  }, [deviceId]);

  return { deviceId, isNew };
}
