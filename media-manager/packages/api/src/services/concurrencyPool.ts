/**
 * Generic sliding-window concurrency limiter.
 *
 * Runs up to `concurrency` tasks at once, starting a new one as soon as any
 * slot frees. Results are returned indexed by original position so ordering
 * is preserved (critical for TS file concatenation).
 */

export interface PoolResult<R> {
  index: number;
  status: 'fulfilled' | 'rejected';
  value?: R;
  reason?: unknown;
}

/**
 * Process items with a sliding-window concurrency limit.
 *
 * Unlike fixed-batch approaches that wait for all N items before starting
 * the next batch, this starts a new task as soon as any slot frees.
 *
 * Never throws — collects fulfilled/rejected per item.
 */
export async function processWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  processor: (item: T, index: number) => Promise<R>
): Promise<PoolResult<R>[]> {
  const results: PoolResult<R>[] = new Array(items.length);
  let nextIndex = 0;

  async function runNext(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      try {
        const value = await processor(items[idx], idx);
        results[idx] = { index: idx, status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { index: idx, status: 'rejected', reason };
      }
    }
  }

  // Launch `concurrency` workers, each pulling from the shared index
  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(concurrency, items.length); i++) {
    workers.push(runNext());
  }

  await Promise.all(workers);
  return results;
}
