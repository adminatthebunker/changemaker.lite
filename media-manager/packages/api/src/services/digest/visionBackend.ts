/**
 * Vision Backend Abstraction
 *
 * Provides a pluggable interface for vision model backends,
 * allowing the digest pipeline to use either Ollama or llama-server (for JoyCaption GGUF).
 */

export type VisionBackendType = 'ollama' | 'llama-server';

export interface VisionBackendConfig {
  type: VisionBackendType;
  baseUrl: string;
  model: string;
  timeout?: number;
  temperature?: number;
  maxTokens?: number;
  /** Enable JSON output mode for structured responses */
  jsonMode?: boolean;
}

/** Options for structured JSON output */
export interface StructuredOutputOptions {
  /** JSON schema defining expected output structure */
  schema?: Record<string, unknown>;
  /** Schema name for llama.cpp */
  schemaName?: string;
}

export interface VisionBackend {
  /** Backend identifier for logging */
  readonly name: string;

  /** Analyze an image and return a text description */
  analyzeImage(imageBase64: string, prompt: string, structuredOutput?: StructuredOutputOptions): Promise<string>;

  /** Check if the backend is available */
  healthCheck(): Promise<boolean>;
}

/**
 * Ollama Vision Backend
 * Uses /api/generate endpoint with images array
 */
export class OllamaVisionBackend implements VisionBackend {
  readonly name = 'ollama';
  private config: VisionBackendConfig;

  constructor(config: VisionBackendConfig) {
    this.config = config;
  }

  async analyzeImage(imageBase64: string, prompt: string, structuredOutput?: StructuredOutputOptions): Promise<string> {
    // Build request body with optional JSON format
    const requestBody: Record<string, unknown> = {
      model: this.config.model,
      prompt,
      images: [imageBase64],
      stream: false,
      think: false,
      options: {
        temperature: this.config.temperature || 0.1,
        num_predict: this.config.maxTokens || 4096,
        num_ctx: 16384,
      },
      keep_alive: '10m',
    };

    // Enable JSON format if structured output requested or jsonMode enabled
    if (structuredOutput?.schema || this.config.jsonMode) {
      requestBody.format = 'json';
    }

    const response = await fetch(`${this.config.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeout || 180000),
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama vision request failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as { response?: string; thinking?: string };
    return data.response || data.thinking || '';
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.config.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return false;

      const data = await response.json() as { models?: Array<{ name: string }> };
      const modelName = this.config.model.split(':')[0];
      return data.models?.some(m => m.name.startsWith(modelName)) ?? false;
    } catch {
      return false;
    }
  }
}

/**
 * llama-server Vision Backend
 * Uses OpenAI-compatible /v1/chat/completions endpoint with multimodal support
 */
export class LlamaServerVisionBackend implements VisionBackend {
  readonly name = 'llama-server';
  private config: VisionBackendConfig;

  constructor(config: VisionBackendConfig) {
    this.config = config;
  }

  async analyzeImage(imageBase64: string, prompt: string, structuredOutput?: StructuredOutputOptions): Promise<string> {
    // Detect MIME type from base64 header or default to jpeg
    let mimeType = 'image/jpeg';
    if (imageBase64.startsWith('/9j/')) {
      mimeType = 'image/jpeg';
    } else if (imageBase64.startsWith('iVBORw')) {
      mimeType = 'image/png';
    }

    // Build request body
    const requestBody: Record<string, unknown> = {
      model: this.config.model,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${imageBase64}` }
          },
          {
            type: 'text',
            text: prompt
          }
        ]
      }],
      max_tokens: this.config.maxTokens || 2048,
      temperature: this.config.temperature || 0.1,
      stream: false,
    };

    // Enable structured JSON output if schema provided or jsonMode enabled
    // llama.cpp server supports response_format with json_schema for constrained output
    if (structuredOutput?.schema) {
      requestBody.response_format = {
        type: 'json_schema',
        json_schema: {
          name: structuredOutput.schemaName || 'response',
          strict: true,
          schema: structuredOutput.schema,
        },
      };
    } else if (this.config.jsonMode) {
      // Basic JSON mode without schema
      requestBody.response_format = { type: 'json_object' };
    }

    const response = await fetch(`${this.config.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeout || 180000),
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`llama-server vision request failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (data.error) {
      throw new Error(`llama-server error: ${data.error.message}`);
    }

    return data.choices?.[0]?.message?.content || '';
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.config.baseUrl}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

/**
 * Create a vision backend based on configuration.
 * Falls back to Ollama if llama-server is unavailable and fallback is enabled.
 */
export function createVisionBackend(config: VisionBackendConfig): VisionBackend {
  switch (config.type) {
    case 'llama-server':
      return new LlamaServerVisionBackend(config);
    case 'ollama':
    default:
      return new OllamaVisionBackend(config);
  }
}

/**
 * Get vision backend configuration from environment variables
 */
export function getVisionBackendConfigFromEnv(): VisionBackendConfig {
  const backendType = (process.env.DIGEST_VISION_BACKEND || 'ollama') as VisionBackendType;

  if (backendType === 'llama-server') {
    return {
      type: 'llama-server',
      baseUrl: process.env.JOYCAPTION_URL || 'http://joycaption:8080',
      model: process.env.JOYCAPTION_MODEL || 'llama-joycaption-beta-one-hf-llava',
      timeout: parseInt(process.env.JOYCAPTION_TIMEOUT || '180000', 10),
    };
  }

  return {
    type: 'ollama',
    baseUrl: process.env.DIGEST_OLLAMA_URL || process.env.OLLAMA_BASE_URL || 'http://ollama:11434',
    model: process.env.DIGEST_VISION_MODEL || 'huihui_ai/qwen3-vl-abliterated:2b',
    timeout: 180000,
  };
}

/**
 * Singleton vision backend instance
 */
let visionBackendInstance: VisionBackend | null = null;

/**
 * Get or create the singleton vision backend instance
 */
export function getVisionBackend(): VisionBackend {
  if (!visionBackendInstance) {
    const config = getVisionBackendConfigFromEnv();
    visionBackendInstance = createVisionBackend(config);
  }
  return visionBackendInstance;
}

/**
 * Clear the singleton instance (useful for testing or config changes)
 */
export function clearVisionBackend(): void {
  visionBackendInstance = null;
}

/**
 * Convenience function to analyze an image with the configured vision backend.
 * Uses the singleton backend instance.
 *
 * @param imageBase64 - Base64-encoded image data
 * @param prompt - Text prompt for the vision model
 * @param structuredOutput - Optional structured output options
 * @returns Vision model response text, or null on error
 */
export async function analyzeImageWithVision(
  imageBase64: string,
  prompt: string,
  structuredOutput?: StructuredOutputOptions
): Promise<string | null> {
  try {
    const backend = getVisionBackend();
    return await backend.analyzeImage(imageBase64, prompt, structuredOutput);
  } catch (error) {
    console.error('[VisionBackend] Error analyzing image:', error);
    return null;
  }
}
