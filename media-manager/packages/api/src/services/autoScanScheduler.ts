import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';

// Setting keys in appSettings table for library scan
const SETTINGS_KEYS = {
  enabled: 'auto_scan_enabled',
  time: 'auto_scan_time',
  lastScheduled: 'auto_scan_last_scheduled',
  lastRun: 'auto_scan_last_run',
} as const;

// Setting keys for public media scan
const PUBLIC_SCAN_SETTINGS_KEYS = {
  enabled: 'auto_public_scan_enabled',
  time: 'auto_public_scan_time',
  lastScheduled: 'auto_public_scan_last_scheduled',
  lastRun: 'auto_public_scan_last_run',
} as const;

// Scheduler state
let schedulerTimeout: NodeJS.Timeout | null = null;
let publicScanTimeout: NodeJS.Timeout | null = null;
let isInitialized = false;

// Import executeJob dynamically to avoid circular imports
let executeJobFn: ((jobId: number) => Promise<void>) | null = null;

export interface AutoScanSettings {
  enabled: boolean;
  time: string; // 'HH:MM' format (24h)
  nextScheduledRun: string | null; // ISO timestamp
  lastRun: string | null; // ISO timestamp
}

/**
 * Set the executeJob function (called from jobs.ts to avoid circular imports)
 */
export function setExecuteJobFn(fn: (jobId: number) => Promise<void>) {
  executeJobFn = fn;
}

/**
 * Get a setting value from appSettings table
 */
async function getSetting(key: string): Promise<string | null> {
  const setting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });
  return setting?.value ?? null;
}

/**
 * Set a setting value in appSettings table (upsert)
 */
async function setSetting(key: string, value: string): Promise<void> {
  const existing = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });

  if (existing) {
    await db.update(schema.appSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(schema.appSettings.key, key));
  } else {
    await db.insert(schema.appSettings).values({
      key,
      value,
      updatedAt: new Date(),
    });
  }
}

/**
 * Calculate milliseconds until the next occurrence of the given time
 */
function getMillisUntilTime(timeStr: string): { ms: number; targetDate: Date } {
  const [hours, minutes] = timeStr.split(':').map(Number);
  const now = new Date();
  const target = new Date();

  target.setHours(hours, minutes, 0, 0);

  // If the time has already passed today, schedule for tomorrow
  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }

  return {
    ms: target.getTime() - now.getTime(),
    targetDate: target,
  };
}

/**
 * Execute the scheduled scan
 */
async function executeScheduledScan(): Promise<void> {
  console.log('[AutoScan] Executing scheduled scan...');

  try {
    // Record the run time
    await setSetting(SETTINGS_KEYS.lastRun, new Date().toISOString());

    // Create a scan job
    const [job] = await db.insert(schema.jobs).values({
      type: 'scan',
      status: 'pending',
      createdAt: new Date(),
    }).returning();

    console.log(`[AutoScan] Created scan job #${job.id}`);

    // Execute the job
    if (executeJobFn) {
      setImmediate(() => executeJobFn!(job.id));
    } else {
      console.error('[AutoScan] executeJob function not set - cannot run scan');
    }

    // Schedule the next scan for tomorrow
    await scheduleNextScan();
  } catch (error) {
    console.error('[AutoScan] Error executing scheduled scan:', error);
    // Still try to schedule next scan
    await scheduleNextScan();
  }
}

/**
 * Schedule the next scan based on current settings
 */
async function scheduleNextScan(): Promise<void> {
  // Clear any existing timeout
  if (schedulerTimeout) {
    clearTimeout(schedulerTimeout);
    schedulerTimeout = null;
  }

  // Check if auto-scan is enabled
  const enabled = await getSetting(SETTINGS_KEYS.enabled);
  if (enabled !== 'true') {
    console.log('[AutoScan] Auto-scan is disabled, not scheduling');
    return;
  }

  // Get configured time
  const time = await getSetting(SETTINGS_KEYS.time);
  if (!time) {
    console.log('[AutoScan] No time configured, not scheduling');
    return;
  }

  // Calculate next run time
  const { ms, targetDate } = getMillisUntilTime(time);

  // Store the scheduled time
  await setSetting(SETTINGS_KEYS.lastScheduled, targetDate.toISOString());

  console.log(`[AutoScan] Scheduling next scan for ${targetDate.toISOString()} (in ${Math.round(ms / 1000 / 60)} minutes)`);

  // Schedule the scan
  schedulerTimeout = setTimeout(() => {
    executeScheduledScan();
  }, ms);
}

/**
 * Get current auto-scan settings
 */
export async function getAutoScanSettings(): Promise<AutoScanSettings> {
  const [enabled, time, lastScheduled, lastRun] = await Promise.all([
    getSetting(SETTINGS_KEYS.enabled),
    getSetting(SETTINGS_KEYS.time),
    getSetting(SETTINGS_KEYS.lastScheduled),
    getSetting(SETTINGS_KEYS.lastRun),
  ]);

  // Calculate next scheduled run if enabled
  let nextScheduledRun: string | null = null;
  if (enabled === 'true' && time) {
    const { targetDate } = getMillisUntilTime(time);
    nextScheduledRun = targetDate.toISOString();
  }

  return {
    enabled: enabled === 'true',
    time: time || '03:00',
    nextScheduledRun,
    lastRun,
  };
}

/**
 * Update auto-scan settings and reschedule if needed
 */
export async function updateAutoScanSettings(
  settings: { enabled?: boolean; time?: string }
): Promise<AutoScanSettings> {
  // Update enabled setting
  if (settings.enabled !== undefined) {
    await setSetting(SETTINGS_KEYS.enabled, settings.enabled ? 'true' : 'false');
  }

  // Update time setting
  if (settings.time !== undefined) {
    await setSetting(SETTINGS_KEYS.time, settings.time);
  }

  // Reschedule based on new settings
  await scheduleNextScan();

  // Return updated settings
  return getAutoScanSettings();
}

// ============================================
// Public Media Auto-Scan Functions
// ============================================

/**
 * Execute the scheduled public scan
 */
async function executeScheduledPublicScan(): Promise<void> {
  console.log('[AutoPublicScan] Executing scheduled public scan...');

  try {
    // Record the run time
    await setSetting(PUBLIC_SCAN_SETTINGS_KEYS.lastRun, new Date().toISOString());

    // Create a public_scan job
    const [job] = await db.insert(schema.jobs).values({
      type: 'public_scan',
      status: 'pending',
      createdAt: new Date(),
    }).returning();

    console.log(`[AutoPublicScan] Created public scan job #${job.id}`);

    // Execute the job
    if (executeJobFn) {
      setImmediate(() => executeJobFn!(job.id));
    } else {
      console.error('[AutoPublicScan] executeJob function not set - cannot run scan');
    }

    // Schedule the next scan for tomorrow
    await scheduleNextPublicScan();
  } catch (error) {
    console.error('[AutoPublicScan] Error executing scheduled public scan:', error);
    // Still try to schedule next scan
    await scheduleNextPublicScan();
  }
}

/**
 * Schedule the next public scan based on current settings
 */
async function scheduleNextPublicScan(): Promise<void> {
  // Clear any existing timeout
  if (publicScanTimeout) {
    clearTimeout(publicScanTimeout);
    publicScanTimeout = null;
  }

  // Check if auto-public-scan is enabled
  const enabled = await getSetting(PUBLIC_SCAN_SETTINGS_KEYS.enabled);
  if (enabled !== 'true') {
    console.log('[AutoPublicScan] Auto-public-scan is disabled, not scheduling');
    return;
  }

  // Get configured time
  const time = await getSetting(PUBLIC_SCAN_SETTINGS_KEYS.time);
  if (!time) {
    console.log('[AutoPublicScan] No time configured, not scheduling');
    return;
  }

  // Calculate next run time
  const { ms, targetDate } = getMillisUntilTime(time);

  // Store the scheduled time
  await setSetting(PUBLIC_SCAN_SETTINGS_KEYS.lastScheduled, targetDate.toISOString());

  console.log(`[AutoPublicScan] Scheduling next public scan for ${targetDate.toISOString()} (in ${Math.round(ms / 1000 / 60)} minutes)`);

  // Schedule the scan
  publicScanTimeout = setTimeout(() => {
    executeScheduledPublicScan();
  }, ms);
}

/**
 * Get current auto-public-scan settings
 */
export async function getAutoPublicScanSettings(): Promise<AutoScanSettings> {
  const [enabled, time, lastScheduled, lastRun] = await Promise.all([
    getSetting(PUBLIC_SCAN_SETTINGS_KEYS.enabled),
    getSetting(PUBLIC_SCAN_SETTINGS_KEYS.time),
    getSetting(PUBLIC_SCAN_SETTINGS_KEYS.lastScheduled),
    getSetting(PUBLIC_SCAN_SETTINGS_KEYS.lastRun),
  ]);

  // Calculate next scheduled run if enabled
  let nextScheduledRun: string | null = null;
  if (enabled === 'true' && time) {
    const { targetDate } = getMillisUntilTime(time);
    nextScheduledRun = targetDate.toISOString();
  }

  return {
    enabled: enabled === 'true',
    time: time || '03:00',
    nextScheduledRun,
    lastRun,
  };
}

/**
 * Update auto-public-scan settings and reschedule if needed
 */
export async function updateAutoPublicScanSettings(
  settings: { enabled?: boolean; time?: string }
): Promise<AutoScanSettings> {
  // Update enabled setting
  if (settings.enabled !== undefined) {
    await setSetting(PUBLIC_SCAN_SETTINGS_KEYS.enabled, settings.enabled ? 'true' : 'false');
  }

  // Update time setting
  if (settings.time !== undefined) {
    await setSetting(PUBLIC_SCAN_SETTINGS_KEYS.time, settings.time);
  }

  // Reschedule based on new settings
  await scheduleNextPublicScan();

  // Return updated settings
  return getAutoPublicScanSettings();
}

// ============================================
// Initialization and Shutdown
// ============================================

/**
 * Initialize the auto-scan scheduler on server startup
 */
export async function initializeAutoScanScheduler(): Promise<void> {
  if (isInitialized) {
    console.log('[AutoScan] Scheduler already initialized');
    return;
  }

  console.log('[AutoScan] Initializing schedulers...');

  try {
    // Initialize library scan
    const libSettings = await getAutoScanSettings();
    if (libSettings.enabled) {
      console.log(`[AutoScan] Library auto-scan enabled, time: ${libSettings.time}`);
      await scheduleNextScan();
    } else {
      console.log('[AutoScan] Library auto-scan is disabled');
    }

    // Initialize public scan
    const pubSettings = await getAutoPublicScanSettings();
    if (pubSettings.enabled) {
      console.log(`[AutoPublicScan] Public auto-scan enabled, time: ${pubSettings.time}`);
      await scheduleNextPublicScan();
    } else {
      console.log('[AutoPublicScan] Public auto-scan is disabled');
    }

    isInitialized = true;
  } catch (error) {
    console.error('[AutoScan] Failed to initialize schedulers:', error);
  }
}

/**
 * Shutdown the scheduler (for graceful server shutdown)
 */
export function shutdownAutoScanScheduler(): void {
  if (schedulerTimeout) {
    clearTimeout(schedulerTimeout);
    schedulerTimeout = null;
  }
  if (publicScanTimeout) {
    clearTimeout(publicScanTimeout);
    publicScanTimeout = null;
  }
  isInitialized = false;
  console.log('[AutoScan] All schedulers shut down');
}
