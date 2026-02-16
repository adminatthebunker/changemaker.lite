/**
 * Model Settings Helper
 *
 * Provides functions to get the configured model for each service.
 * Checks database settings first, then falls back to environment variables.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';

// Database keys for model settings
const MODEL_SETTINGS_KEYS = {
  visionModel: 'ollama_digest_vision_model',
  textModel: 'ollama_digest_text_model',
  contentSafetyModel: 'ollama_content_safety_model',
} as const;

// Database keys for JoyTag settings
const JOYTAG_SETTINGS_KEYS = {
  enabled: 'joytag_enabled',
  threshold: 'joytag_threshold',
  topK: 'joytag_top_k',
  batchSize: 'joytag_batch_size',
} as const;

// Default models (environment variable fallbacks)
const DEFAULT_MODELS = {
  visionModel: process.env.DIGEST_VISION_MODEL || 'huihui_ai/qwen3-vl-abliterated:2b',
  textModel: process.env.DIGEST_TEXT_MODEL || 'huihui_ai/qwen3-abliterated:4b',
  contentSafetyModel: process.env.OLLAMA_MODEL || 'llama-guard3:1b',
};

// Cache settings for a short period to avoid excessive DB queries
let settingsCache: Record<string, string> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 30000; // 30 seconds

async function loadSettings(): Promise<Record<string, string>> {
  const now = Date.now();

  // Return cached settings if still valid
  if (settingsCache && (now - cacheTimestamp) < CACHE_TTL_MS) {
    return settingsCache;
  }

  const settings: Record<string, string> = {};

  try {
    // Load all model settings in one query
    for (const [key, dbKey] of Object.entries(MODEL_SETTINGS_KEYS)) {
      const setting = await db.query.appSettings.findFirst({
        where: eq(schema.appSettings.key, dbKey),
      });
      if (setting?.value) {
        settings[key] = setting.value;
      }
    }

    // Update cache
    settingsCache = settings;
    cacheTimestamp = now;
  } catch (error) {
    console.warn('Failed to load model settings from database:', error);
    // Return empty settings to use defaults
  }

  return settings;
}

/**
 * Clear the settings cache (call after updating settings)
 */
export function clearModelSettingsCache(): void {
  settingsCache = null;
  cacheTimestamp = 0;
}

/**
 * Get the vision model for digest frame analysis
 */
export async function getDigestVisionModel(): Promise<string> {
  const settings = await loadSettings();
  return settings.visionModel || DEFAULT_MODELS.visionModel;
}

/**
 * Get the text model for digest tagging, classification, and synthesis
 */
export async function getDigestTextModel(): Promise<string> {
  const settings = await loadSettings();
  return settings.textModel || DEFAULT_MODELS.textModel;
}

/**
 * Get the content safety model
 */
export async function getContentSafetyModel(): Promise<string> {
  const settings = await loadSettings();
  return settings.contentSafetyModel || DEFAULT_MODELS.contentSafetyModel;
}

/**
 * Get all model settings at once
 */
export async function getAllModelSettings(): Promise<{
  visionModel: string;
  textModel: string;
  contentSafetyModel: string;
}> {
  const settings = await loadSettings();
  return {
    visionModel: settings.visionModel || DEFAULT_MODELS.visionModel,
    textModel: settings.textModel || DEFAULT_MODELS.textModel,
    contentSafetyModel: settings.contentSafetyModel || DEFAULT_MODELS.contentSafetyModel,
  };
}

// === JoyTag Settings ===

// JoyTag settings cache (separate from model settings)
let joytagCache: JoyTagSettings | null = null;
let joytagCacheTimestamp = 0;

export interface JoyTagSettings {
  enabled: boolean;
  threshold: number;
  topK: number;
  batchSize: number;
}

const DEFAULT_JOYTAG_SETTINGS: JoyTagSettings = {
  enabled: process.env.JOYTAG_ENABLED !== 'false',
  threshold: parseFloat(process.env.JOYTAG_THRESHOLD || '0.35'),
  topK: parseInt(process.env.JOYTAG_TOP_K || '50', 10),
  batchSize: parseInt(process.env.JOYTAG_BATCH_SIZE || '8', 10),
};

/**
 * Load JoyTag settings from database
 */
async function loadJoyTagSettings(): Promise<JoyTagSettings> {
  const now = Date.now();

  // Return cached settings if still valid
  if (joytagCache && (now - joytagCacheTimestamp) < CACHE_TTL_MS) {
    return joytagCache;
  }

  const settings: JoyTagSettings = { ...DEFAULT_JOYTAG_SETTINGS };

  try {
    // Load enabled setting
    const enabledSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, JOYTAG_SETTINGS_KEYS.enabled),
    });
    if (enabledSetting?.value) {
      settings.enabled = enabledSetting.value === 'true';
    }

    // Load threshold setting
    const thresholdSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, JOYTAG_SETTINGS_KEYS.threshold),
    });
    if (thresholdSetting?.value) {
      settings.threshold = parseFloat(thresholdSetting.value);
    }

    // Load topK setting
    const topKSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, JOYTAG_SETTINGS_KEYS.topK),
    });
    if (topKSetting?.value) {
      settings.topK = parseInt(topKSetting.value, 10);
    }

    // Load batchSize setting
    const batchSizeSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, JOYTAG_SETTINGS_KEYS.batchSize),
    });
    if (batchSizeSetting?.value) {
      settings.batchSize = parseInt(batchSizeSetting.value, 10);
    }

    // Update cache
    joytagCache = settings;
    joytagCacheTimestamp = now;
  } catch (error) {
    console.warn('Failed to load JoyTag settings from database:', error);
  }

  return settings;
}

/**
 * Get JoyTag settings
 */
export async function getJoyTagSettings(): Promise<JoyTagSettings> {
  return loadJoyTagSettings();
}

/**
 * Set JoyTag settings in database
 */
export async function setJoyTagSettings(settings: Partial<JoyTagSettings>): Promise<void> {
  const updates: Array<{ key: string; value: string }> = [];

  if (settings.enabled !== undefined) {
    updates.push({ key: JOYTAG_SETTINGS_KEYS.enabled, value: String(settings.enabled) });
  }
  if (settings.threshold !== undefined) {
    updates.push({ key: JOYTAG_SETTINGS_KEYS.threshold, value: String(settings.threshold) });
  }
  if (settings.topK !== undefined) {
    updates.push({ key: JOYTAG_SETTINGS_KEYS.topK, value: String(settings.topK) });
  }
  if (settings.batchSize !== undefined) {
    updates.push({ key: JOYTAG_SETTINGS_KEYS.batchSize, value: String(settings.batchSize) });
  }

  for (const { key, value } of updates) {
    await db.insert(schema.appSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: { value, updatedAt: new Date() },
      });
  }

  // Clear cache after update
  clearJoyTagSettingsCache();
}

/**
 * Clear JoyTag settings cache
 */
export function clearJoyTagSettingsCache(): void {
  joytagCache = null;
  joytagCacheTimestamp = 0;
}
