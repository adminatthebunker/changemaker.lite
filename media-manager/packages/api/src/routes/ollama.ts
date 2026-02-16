import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { adminMiddleware } from '../middleware/auth.js';
import { randomUUID } from 'crypto';
import { clearModelSettingsCache, getJoyTagSettings, setJoyTagSettings, clearJoyTagSettingsCache } from '../services/modelSettings.js';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://ollama:11434';
const JOYCAPTION_URL = process.env.JOYCAPTION_URL || 'http://joycaption:8080';
const JOYCAPTION_MODEL = process.env.JOYCAPTION_MODEL || 'llama-joycaption-beta-one-hf-llava';
const JOYTAG_URL = process.env.JOYTAG_URL || 'http://joytag:5003';
const WHISPER_URL = process.env.DIGEST_WHISPER_URL || 'http://whisper:5000';
const FACE_RECOGNITION_URL = process.env.FACE_RECOGNITION_URL || 'http://face-recognition:5001';
const YOLO_DETECTION_URL = process.env.YOLO_DETECTION_URL || 'http://yolo-detection:5002';
const SCENE_DETECTION_URL = process.env.SCENE_DETECTION_URL || 'http://scene-detection:5004';

// Store active pull operations for SSE streaming
const pullOperations = new Map<string, {
  status: 'pulling' | 'completed' | 'error';
  progress: PullProgress | null;
  error?: string;
  subscribers: Set<(data: string) => void>;
}>();

interface PullProgress {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
}

interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details: {
    format: string;
    family: string;
    families: string[] | null;
    parameter_size: string;
    quantization_level: string;
  };
}

interface RunningModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  expires_at: string;
  size_vram: number;
}

// Model settings keys
const MODEL_SETTINGS = {
  visionModel: 'ollama_digest_vision_model',
  textModel: 'ollama_digest_text_model',
  contentSafetyModel: 'ollama_content_safety_model',
} as const;

// Default models (fallbacks)
const DEFAULT_MODELS = {
  visionModel: process.env.DIGEST_VISION_MODEL || 'huihui_ai/qwen3-vl-abliterated:2b',
  textModel: process.env.DIGEST_TEXT_MODEL || 'huihui_ai/qwen3-abliterated:4b',
  contentSafetyModel: process.env.OLLAMA_MODEL || 'llama-guard3:1b',
};

export async function ollamaRoutes(fastify: FastifyInstance) {
  // Apply admin middleware to all routes
  fastify.addHook('preHandler', adminMiddleware);

  // ==========================================
  // Health Check (Ollama)
  // ==========================================
  fastify.get('/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        return { healthy: true, baseUrl: OLLAMA_BASE_URL };
      } else {
        return { healthy: false, baseUrl: OLLAMA_BASE_URL, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: OLLAMA_BASE_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (JoyTag Visual Tagging)
  // ==========================================
  fastify.get('/joytag/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${JOYTAG_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as {
          status: string;
          model_loaded: boolean;
          gpu_available: boolean;
          provider?: string;
          tag_count: number;
        };
        return {
          healthy: data.model_loaded,
          baseUrl: JOYTAG_URL,
          status: data.status,
          modelLoaded: data.model_loaded,
          gpuAvailable: data.gpu_available,
          provider: data.provider,
          tagCount: data.tag_count,
        };
      } else {
        return {
          healthy: false,
          baseUrl: JOYTAG_URL,
          error: `HTTP ${response.status}`,
        };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: JOYTAG_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (JoyCaption / llama-server)
  // ==========================================
  fastify.get('/joycaption/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      // llama-server exposes a /health endpoint
      const response = await fetch(`${JOYCAPTION_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as { status?: string };
        return {
          healthy: true,
          baseUrl: JOYCAPTION_URL,
          model: JOYCAPTION_MODEL,
          status: data.status || 'ok',
        };
      } else {
        return {
          healthy: false,
          baseUrl: JOYCAPTION_URL,
          model: JOYCAPTION_MODEL,
          error: `HTTP ${response.status}`,
        };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: JOYCAPTION_URL,
        model: JOYCAPTION_MODEL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (Whisper Transcription)
  // ==========================================
  fastify.get('/whisper/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${WHISPER_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as {
          status?: string;
          model?: string;
          device?: string;
        };
        return {
          healthy: true,
          baseUrl: WHISPER_URL,
          model: data.model,
          device: data.device,
        };
      } else {
        return { healthy: false, baseUrl: WHISPER_URL, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: WHISPER_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (Face Recognition / InsightFace)
  // ==========================================
  fastify.get('/face-recognition/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${FACE_RECOGNITION_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as {
          status?: string;
          gpu_available?: boolean;
        };
        return {
          healthy: true,
          baseUrl: FACE_RECOGNITION_URL,
          gpuAvailable: data.gpu_available,
        };
      } else {
        return { healthy: false, baseUrl: FACE_RECOGNITION_URL, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: FACE_RECOGNITION_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (YOLO Detection)
  // ==========================================
  fastify.get('/yolo-detection/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${YOLO_DETECTION_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as {
          status?: string;
          model?: string;
          device?: string;
        };
        return {
          healthy: true,
          baseUrl: YOLO_DETECTION_URL,
          model: data.model,
          device: data.device,
        };
      } else {
        return { healthy: false, baseUrl: YOLO_DETECTION_URL, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: YOLO_DETECTION_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // Health Check (Scene Detection / PySceneDetect)
  // ==========================================
  fastify.get('/scene-detection/health', async (request, reply) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${SCENE_DETECTION_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as {
          status?: string;
        };
        return {
          healthy: true,
          baseUrl: SCENE_DETECTION_URL,
          status: data.status,
        };
      } else {
        return { healthy: false, baseUrl: SCENE_DETECTION_URL, error: `HTTP ${response.status}` };
      }
    } catch (error) {
      return {
        healthy: false,
        baseUrl: SCENE_DETECTION_URL,
        error: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  });

  // ==========================================
  // List Installed Models
  // ==========================================
  fastify.get('/models', async (request, reply) => {
    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
      if (!response.ok) {
        return reply.status(502).send({ error: 'Failed to fetch models from Ollama' });
      }

      const data = await response.json() as { models: OllamaModel[] };
      return { models: data.models || [] };
    } catch (error) {
      return reply.status(502).send({
        error: error instanceof Error ? error.message : 'Failed to connect to Ollama',
      });
    }
  });

  // ==========================================
  // List Running Models (VRAM)
  // ==========================================
  fastify.get('/running', async (request, reply) => {
    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/ps`);
      if (!response.ok) {
        return reply.status(502).send({ error: 'Failed to fetch running models from Ollama' });
      }

      const data = await response.json() as { models: RunningModel[] };
      return { models: data.models || [] };
    } catch (error) {
      return reply.status(502).send({
        error: error instanceof Error ? error.message : 'Failed to connect to Ollama',
      });
    }
  });

  // ==========================================
  // Pull Model (Start)
  // ==========================================
  fastify.post('/models/pull', async (request, reply) => {
    const { name } = request.body as { name: string };

    if (!name || typeof name !== 'string') {
      return reply.status(400).send({ error: 'Model name is required' });
    }

    const operationId = randomUUID();

    // Initialize the pull operation
    pullOperations.set(operationId, {
      status: 'pulling',
      progress: null,
      subscribers: new Set(),
    });

    // Start the pull in the background
    pullModel(operationId, name);

    return { operationId };
  });

  // ==========================================
  // Pull Model Stream (SSE)
  // ==========================================
  fastify.get('/models/pull/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };

    const operation = pullOperations.get(id);
    if (!operation) {
      return reply.status(404).send({ error: 'Pull operation not found' });
    }

    // Set up SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    // Send current progress if available
    if (operation.progress) {
      reply.raw.write(`data: ${JSON.stringify({ type: 'progress', ...operation.progress })}\n\n`);
    }

    // If already done, send final status and close
    if (operation.status === 'completed') {
      reply.raw.write(`data: ${JSON.stringify({ type: 'complete', message: 'Model pulled successfully' })}\n\n`);
      reply.raw.end();
      return;
    } else if (operation.status === 'error') {
      reply.raw.write(`data: ${JSON.stringify({ type: 'error', message: operation.error || 'Pull failed' })}\n\n`);
      reply.raw.end();
      return;
    }

    // Subscribe to updates
    const subscriber = (data: string) => {
      reply.raw.write(`data: ${data}\n\n`);
    };

    operation.subscribers.add(subscriber);

    // Clean up on disconnect
    request.raw.on('close', () => {
      operation.subscribers.delete(subscriber);
      // Clean up completed operations after all subscribers disconnect
      if (operation.subscribers.size === 0 && operation.status !== 'pulling') {
        setTimeout(() => {
          if (pullOperations.get(id)?.subscribers.size === 0) {
            pullOperations.delete(id);
          }
        }, 60000); // Clean up after 1 minute
      }
    });
  });

  // ==========================================
  // Delete Model
  // ==========================================
  fastify.delete('/models/:name', async (request, reply) => {
    const { name } = request.params as { name: string };

    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return reply.status(response.status).send({
          error: errorText || 'Failed to delete model',
        });
      }

      return { success: true, message: `Model ${name} deleted` };
    } catch (error) {
      return reply.status(502).send({
        error: error instanceof Error ? error.message : 'Failed to connect to Ollama',
      });
    }
  });

  // ==========================================
  // Load Model into VRAM
  // ==========================================
  fastify.post('/models/:name/load', async (request, reply) => {
    const { name } = request.params as { name: string };
    const { keep_alive = '10m' } = request.body as { keep_alive?: string } || {};

    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: name,
          prompt: 'hello',
          stream: false,
          keep_alive,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return reply.status(response.status).send({
          error: errorText || 'Failed to load model',
        });
      }

      return { success: true, message: `Model ${name} loaded` };
    } catch (error) {
      return reply.status(502).send({
        error: error instanceof Error ? error.message : 'Failed to connect to Ollama',
      });
    }
  });

  // ==========================================
  // Unload Model from VRAM
  // ==========================================
  fastify.post('/models/:name/unload', async (request, reply) => {
    const { name } = request.params as { name: string };

    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: name,
          prompt: '',
          stream: false,
          keep_alive: 0,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return reply.status(response.status).send({
          error: errorText || 'Failed to unload model',
        });
      }

      return { success: true, message: `Model ${name} unloaded` };
    } catch (error) {
      return reply.status(502).send({
        error: error instanceof Error ? error.message : 'Failed to connect to Ollama',
      });
    }
  });

  // ==========================================
  // Get Model Settings
  // ==========================================
  fastify.get('/settings', async (request, reply) => {
    const settings: Record<string, string> = {};

    // Get all model settings from database
    for (const [key, dbKey] of Object.entries(MODEL_SETTINGS)) {
      const setting = await db.query.appSettings.findFirst({
        where: eq(schema.appSettings.key, dbKey),
      });
      settings[key] = setting?.value || DEFAULT_MODELS[key as keyof typeof DEFAULT_MODELS];
    }

    return settings;
  });

  // ==========================================
  // Update Model Settings
  // ==========================================
  fastify.put('/settings', async (request, reply) => {
    const { visionModel, textModel, contentSafetyModel } = request.body as {
      visionModel?: string;
      textModel?: string;
      contentSafetyModel?: string;
    };

    const updates: Array<{ key: string; value: string }> = [];

    if (visionModel) {
      updates.push({ key: MODEL_SETTINGS.visionModel, value: visionModel });
    }
    if (textModel) {
      updates.push({ key: MODEL_SETTINGS.textModel, value: textModel });
    }
    if (contentSafetyModel) {
      updates.push({ key: MODEL_SETTINGS.contentSafetyModel, value: contentSafetyModel });
    }

    // Upsert each setting
    for (const { key, value } of updates) {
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

    // Clear the model settings cache so new settings take effect immediately
    clearModelSettingsCache();

    return { success: true };
  });

  // ==========================================
  // Get JoyTag Settings
  // ==========================================
  fastify.get('/joytag/settings', async (request, reply) => {
    try {
      const settings = await getJoyTagSettings();
      return settings;
    } catch (error) {
      return reply.status(500).send({
        error: error instanceof Error ? error.message : 'Failed to get JoyTag settings',
      });
    }
  });

  // ==========================================
  // Update JoyTag Settings
  // ==========================================
  fastify.put('/joytag/settings', async (request, reply) => {
    const { enabled, threshold, topK, batchSize } = request.body as {
      enabled?: boolean;
      threshold?: number;
      topK?: number;
      batchSize?: number;
    };

    try {
      await setJoyTagSettings({ enabled, threshold, topK, batchSize });

      // Clear the cache so new settings take effect immediately
      clearJoyTagSettingsCache();

      return { success: true };
    } catch (error) {
      return reply.status(500).send({
        error: error instanceof Error ? error.message : 'Failed to update JoyTag settings',
      });
    }
  });
}

// Background function to pull a model and stream progress
async function pullModel(operationId: string, modelName: string) {
  const operation = pullOperations.get(operationId);
  if (!operation) return;

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelName, stream: true }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      operation.status = 'error';
      operation.error = errorText || 'Failed to pull model';
      notifySubscribers(operation, { type: 'error', message: operation.error });
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      operation.status = 'error';
      operation.error = 'No response body';
      notifySubscribers(operation, { type: 'error', message: operation.error });
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse NDJSON lines
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      for (const line of lines) {
        if (!line.trim()) continue;

        try {
          const progress = JSON.parse(line) as PullProgress;
          operation.progress = progress;

          // Calculate percentage if we have total and completed
          let percent: number | undefined;
          if (progress.total && progress.completed) {
            percent = Math.round((progress.completed / progress.total) * 100);
          }

          notifySubscribers(operation, {
            type: 'progress',
            status: progress.status,
            digest: progress.digest,
            total: progress.total,
            completed: progress.completed,
            percent,
          });
        } catch (e) {
          // Ignore parse errors for incomplete lines
        }
      }
    }

    // Process any remaining buffer
    if (buffer.trim()) {
      try {
        const progress = JSON.parse(buffer) as PullProgress;
        operation.progress = progress;
      } catch (e) {
        // Ignore
      }
    }

    operation.status = 'completed';
    notifySubscribers(operation, { type: 'complete', message: 'Model pulled successfully' });
  } catch (error) {
    operation.status = 'error';
    operation.error = error instanceof Error ? error.message : 'Pull failed';
    notifySubscribers(operation, { type: 'error', message: operation.error });
  }
}

function notifySubscribers(
  operation: { subscribers: Set<(data: string) => void> },
  data: Record<string, unknown>
) {
  const message = JSON.stringify(data);
  for (const subscriber of operation.subscribers) {
    subscriber(message);
  }
}

// Export helper function to get model settings (for use by other services)
export async function getModelSetting(key: keyof typeof MODEL_SETTINGS): Promise<string> {
  const dbKey = MODEL_SETTINGS[key];
  const setting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, dbKey),
  });
  return setting?.value || DEFAULT_MODELS[key];
}
