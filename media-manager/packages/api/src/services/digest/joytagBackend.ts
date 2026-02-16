/**
 * JoyTag Backend Service
 *
 * HTTP client for the JoyTag visual tagging service.
 * JoyTag uses a Vision Transformer (ViT-B/16) to predict 5,000+ Danbooru-style tags
 * directly from images, providing multi-label classification with confidence scores.
 */

import { getJoyTagSettings } from '../modelSettings.js';

export interface JoyTagConfig {
  baseUrl: string;
  enabled: boolean;
  threshold: number;
  topK: number;
  timeout: number;
  fallbackOnError: boolean;
}

export interface JoyTagTag {
  tag: string;
  confidence: number;
}

export interface JoyTagResult {
  tags: JoyTagTag[];
  inferenceMs: number;
  modelVersion: string;
}

export interface JoyTagBatchImage {
  index: number;
  imageBase64: string;
  timestamp?: number;
}

export interface JoyTagBatchResult {
  index: number;
  timestamp?: number;
  tags: JoyTagTag[];
  inferenceMs: number;
}

export interface JoyTagBatchResponse {
  results: JoyTagBatchResult[];
  batchInferenceMs: number;
  imagesProcessed: number;
}

export interface JoyTagHealthResponse {
  status: string;
  modelLoaded: boolean;
  gpuAvailable: boolean;
  provider?: string;
  tagCount: number;
}

/**
 * JoyTag Backend Client
 */
export class JoyTagBackend {
  private config: JoyTagConfig;

  constructor(config: JoyTagConfig) {
    this.config = config;
  }

  /**
   * Check if JoyTag is enabled
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Analyze a single image and return predicted tags
   */
  async analyzeImage(imageBase64: string): Promise<JoyTagResult> {
    if (!this.config.enabled) {
      throw new Error('JoyTag is disabled');
    }

    const response = await fetch(`${this.config.baseUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeout),
      body: JSON.stringify({
        image_base64: imageBase64,
        threshold: this.config.threshold,
        top_k: this.config.topK,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`JoyTag request failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as {
      tags: Array<{ tag: string; confidence: number }>;
      inference_ms: number;
      model_version: string;
    };

    return {
      tags: data.tags,
      inferenceMs: data.inference_ms,
      modelVersion: data.model_version,
    };
  }

  /**
   * Analyze multiple images in a batch for better GPU efficiency
   */
  async analyzeBatch(images: JoyTagBatchImage[]): Promise<JoyTagBatchResponse> {
    if (!this.config.enabled) {
      throw new Error('JoyTag is disabled');
    }

    if (images.length === 0) {
      return {
        results: [],
        batchInferenceMs: 0,
        imagesProcessed: 0,
      };
    }

    const response = await fetch(`${this.config.baseUrl}/analyze_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeout * images.length),
      body: JSON.stringify({
        images: images.map(img => ({
          index: img.index,
          image_base64: img.imageBase64,
          timestamp: img.timestamp,
        })),
        threshold: this.config.threshold,
        top_k: this.config.topK,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`JoyTag batch request failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as {
      results: Array<{
        index: number;
        timestamp?: number;
        tags: Array<{ tag: string; confidence: number }>;
        inference_ms: number;
      }>;
      batch_inference_ms: number;
      images_processed: number;
    };

    return {
      results: data.results.map(r => ({
        index: r.index,
        timestamp: r.timestamp,
        tags: r.tags,
        inferenceMs: r.inference_ms,
      })),
      batchInferenceMs: data.batch_inference_ms,
      imagesProcessed: data.images_processed,
    };
  }

  /**
   * Check if JoyTag service is available
   */
  async healthCheck(): Promise<JoyTagHealthResponse> {
    try {
      const response = await fetch(`${this.config.baseUrl}/health`, {
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        return {
          status: 'error',
          modelLoaded: false,
          gpuAvailable: false,
          tagCount: 0,
        };
      }

      const data = await response.json() as {
        status: string;
        model_loaded: boolean;
        gpu_available: boolean;
        provider?: string;
        tag_count: number;
      };

      return {
        status: data.status,
        modelLoaded: data.model_loaded,
        gpuAvailable: data.gpu_available,
        provider: data.provider,
        tagCount: data.tag_count,
      };
    } catch {
      return {
        status: 'unavailable',
        modelLoaded: false,
        gpuAvailable: false,
        tagCount: 0,
      };
    }
  }

  /**
   * Get the full list of available tags from the service
   */
  async getAvailableTags(): Promise<string[]> {
    const response = await fetch(`${this.config.baseUrl}/tags`, {
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error('Failed to fetch JoyTag tag list');
    }

    const data = await response.json() as { count: number; tags: string[] };
    return data.tags;
  }
}

/**
 * Get JoyTag configuration from environment variables
 */
export function getJoyTagConfigFromEnv(): JoyTagConfig {
  return {
    baseUrl: process.env.JOYTAG_URL || 'http://joytag:5003',
    enabled: process.env.JOYTAG_ENABLED !== 'false',
    threshold: parseFloat(process.env.JOYTAG_THRESHOLD || '0.35'),
    topK: parseInt(process.env.JOYTAG_TOP_K || '50', 10),
    timeout: parseInt(process.env.JOYTAG_TIMEOUT || '30000', 10),
    fallbackOnError: process.env.JOYTAG_FALLBACK_ON_ERROR !== 'false',
  };
}

/**
 * Get JoyTag configuration with database settings override
 */
export async function getJoyTagConfig(): Promise<JoyTagConfig> {
  const envConfig = getJoyTagConfigFromEnv();

  try {
    const dbSettings = await getJoyTagSettings();
    return {
      ...envConfig,
      enabled: dbSettings.enabled ?? envConfig.enabled,
      threshold: dbSettings.threshold ?? envConfig.threshold,
      topK: dbSettings.topK ?? envConfig.topK,
    };
  } catch {
    // Fall back to env config if DB unavailable
    return envConfig;
  }
}

/**
 * Create a JoyTag backend instance with configuration from environment/database
 */
export async function createJoyTagBackend(): Promise<JoyTagBackend> {
  const config = await getJoyTagConfig();
  return new JoyTagBackend(config);
}

/**
 * Singleton instance for reuse across the application
 */
let joytagInstance: JoyTagBackend | null = null;

export async function getJoyTagBackend(): Promise<JoyTagBackend> {
  if (!joytagInstance) {
    joytagInstance = await createJoyTagBackend();
  }
  return joytagInstance;
}

/**
 * Clear the singleton instance (useful for testing or config changes)
 */
export function clearJoyTagBackend(): void {
  joytagInstance = null;
}

/**
 * Convenience function to analyze a single image with JoyTag.
 * Uses the singleton backend instance.
 *
 * @param imageBase64 - Base64-encoded image data
 * @returns JoyTag result with tags and inference time, or null if disabled/error
 */
export async function analyzeImageWithJoyTag(
  imageBase64: string
): Promise<JoyTagResult | null> {
  try {
    const backend = await getJoyTagBackend();
    if (!backend.isEnabled()) {
      return null;
    }
    return await backend.analyzeImage(imageBase64);
  } catch (error) {
    console.error('[JoyTag] Error analyzing image:', error);
    return null;
  }
}

/**
 * Convenience function to analyze multiple images with JoyTag.
 * Uses the singleton backend instance with batch API for efficiency.
 *
 * @param imagesBase64 - Array of base64-encoded images
 * @returns Array of JoyTag results (in same order as input)
 */
export async function analyzeImagesBatchWithJoyTag(
  imagesBase64: string[]
): Promise<Array<JoyTagResult | null>> {
  try {
    const backend = await getJoyTagBackend();
    if (!backend.isEnabled()) {
      return imagesBase64.map(() => null);
    }

    const batchInput = imagesBase64.map((imageBase64, index) => ({
      index,
      imageBase64,
    }));

    const result = await backend.analyzeBatch(batchInput);

    // Build result array in original order
    const resultsMap = new Map(
      result.results.map(r => [r.index, r])
    );

    return imagesBase64.map((_, i) => {
      const r = resultsMap.get(i);
      if (!r) return null;
      return {
        tags: r.tags,
        inferenceMs: r.inferenceMs,
        modelVersion: 'batch',
      };
    });
  } catch (error) {
    console.error('[JoyTag] Error in batch analysis:', error);
    return imagesBase64.map(() => null);
  }
}
