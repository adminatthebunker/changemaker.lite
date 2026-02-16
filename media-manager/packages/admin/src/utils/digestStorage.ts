/**
 * IndexedDB storage for digest stage results and logs.
 * Provides much larger storage than localStorage (~50MB+ vs ~5MB).
 */

const DB_NAME = 'media-manager-digest';
const DB_VERSION = 1;
const STORE_NAME = 'digestData';

interface DigestStorageEntry {
  id: string;
  digestId: number;
  type: 'stageResults' | 'logs';
  data: unknown;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function initDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('digestId', 'digestId', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
  });

  return dbPromise;
}

function getStorageKey(digestId: number, type: 'stageResults' | 'logs'): string {
  return `digest_${digestId}_${type}`;
}

/**
 * Save digest data to IndexedDB.
 * Falls back to localStorage if IndexedDB fails.
 */
export async function saveDigestData(
  digestId: number,
  type: 'stageResults' | 'logs',
  data: unknown
): Promise<void> {
  const key = getStorageKey(digestId, type);

  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    const entry: DigestStorageEntry = {
      id: key,
      digestId,
      type,
      data,
      updatedAt: Date.now(),
    };

    await new Promise<void>((resolve, reject) => {
      const request = store.put(entry);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('IndexedDB save failed, trying localStorage:', err);
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (localErr) {
      console.warn('localStorage fallback also failed:', localErr);
    }
  }
}

/**
 * Load digest data from IndexedDB.
 * Falls back to localStorage if IndexedDB fails or data not found.
 * Also migrates localStorage data to IndexedDB if found.
 */
export async function loadDigestData<T>(
  digestId: number,
  type: 'stageResults' | 'logs'
): Promise<T | null> {
  const key = getStorageKey(digestId, type);

  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);

    const entry = await new Promise<DigestStorageEntry | undefined>((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    if (entry) {
      return entry.data as T;
    }

    // Check localStorage for migration
    const localData = localStorage.getItem(key);
    if (localData) {
      const parsed = JSON.parse(localData) as T;
      // Migrate to IndexedDB
      await saveDigestData(digestId, type, parsed);
      localStorage.removeItem(key);
      return parsed;
    }

    return null;
  } catch (err) {
    console.warn('IndexedDB load failed, trying localStorage:', err);
    try {
      const data = localStorage.getItem(key);
      return data ? (JSON.parse(data) as T) : null;
    } catch {
      return null;
    }
  }
}

/**
 * Clean up old digest entries beyond the max age.
 */
export async function cleanupOldEntries(maxAgeMs: number = 7 * 24 * 60 * 60 * 1000): Promise<void> {
  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('updatedAt');
    const cutoff = Date.now() - maxAgeMs;

    await new Promise<void>((resolve, reject) => {
      const request = index.openCursor(IDBKeyRange.upperBound(cutoff));

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          resolve();
        }
      };

      request.onerror = () => reject(request.error);
    });

    // Also clean up any remaining localStorage digest keys
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('digest_') && (k.endsWith('_stageResults') || k.endsWith('_logs'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (err) {
    console.warn('Cleanup failed:', err);
  }
}
