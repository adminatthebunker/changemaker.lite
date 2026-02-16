/**
 * Simple in-memory cache with TTL for semi-static data.
 * Suitable for single-instance deployments.
 * For multi-instance deployments, consider Redis.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MemoryCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor() {
    // Run cleanup every 5 minutes to remove expired entries
    this.cleanupInterval = setInterval(() => this.cleanup(), 5 * 60 * 1000);
  }

  /**
   * Get a cached value, or compute and cache it if missing/expired
   * @param key - Cache key
   * @param ttlMs - Time to live in milliseconds
   * @param compute - Function to compute the value if not cached
   */
  async getOrCompute<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;

    if (entry && entry.expiresAt > now) {
      return entry.value;
    }

    const value = await compute();
    this.cache.set(key, { value, expiresAt: now + ttlMs });
    return value;
  }

  /**
   * Get a cached value without computing
   */
  get<T>(key: string): T | undefined {
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    if (entry && entry.expiresAt > Date.now()) {
      return entry.value;
    }
    return undefined;
  }

  /**
   * Set a cached value
   */
  set<T>(key: string, value: T, ttlMs: number): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  /**
   * Invalidate a specific cache entry
   */
  invalidate(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Invalidate all entries matching a prefix
   */
  invalidatePrefix(prefix: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Clear all cached entries
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Remove expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Stop the cleanup interval (for graceful shutdown)
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }
}

// Singleton cache instance
export const cache = new MemoryCache();

// Common TTL values
export const CACHE_TTL = {
  SHORT: 30 * 1000,         // 30 seconds - for rapidly changing data
  MEDIUM: 5 * 60 * 1000,    // 5 minutes - for moderately static data
  LONG: 30 * 60 * 1000,     // 30 minutes - for static data (tags, categories)
  HOUR: 60 * 60 * 1000,     // 1 hour - for very static data (studio lists)
} as const;
