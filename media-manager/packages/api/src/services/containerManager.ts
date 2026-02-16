/**
 * Container Manager Service
 *
 * Provides on-demand container lifecycle management for AI services.
 * Uses Docker socket mounted at /var/run/docker.sock.
 *
 * Features:
 * - Auto-start containers when needed
 * - Wait for health checks with timeout
 * - Graceful error handling and fallback
 * - Support for docker compose service naming conventions
 */

import Docker from 'dockerode';

// Initialize Docker client using mounted socket
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// When true, containers are assumed to be running and lifecycle management is disabled
// Use this when all AI containers run continuously and fit within VRAM limits
const DISABLE_LIFECYCLE = process.env.DISABLE_CONTAINER_LIFECYCLE === 'true';

// Container configuration registry
interface ContainerConfig {
  serviceName: string;
  containerName: string;
  healthEndpoint: string;
  healthTimeout: number;
  startupGracePeriod: number;
  requiresGpu: boolean;
}

// Registry of AI containers
const AI_CONTAINERS: Record<string, ContainerConfig> = {
  'face-recognition': {
    serviceName: 'face-recognition',
    containerName: 'media-manager-face-recognition-1',
    healthEndpoint: 'http://face-recognition:5001/health',
    healthTimeout: 90000,
    startupGracePeriod: 60000,
    requiresGpu: true,
  },
  'yolo-detection': {
    serviceName: 'yolo-detection',
    containerName: 'media-manager-yolo-detection-1',
    healthEndpoint: 'http://yolo-detection:5002/health',
    healthTimeout: 150000,
    startupGracePeriod: 120000,
    requiresGpu: true,
  },
  'joytag': {
    serviceName: 'joytag',
    containerName: 'media-manager-joytag-1',
    healthEndpoint: 'http://joytag:5003/health',
    healthTimeout: 150000,
    startupGracePeriod: 120000,
    requiresGpu: true,
  },
  'ollama': {
    serviceName: 'ollama',
    containerName: 'media-manager-ollama-1',
    healthEndpoint: 'http://ollama:11434/',
    healthTimeout: 210000,
    startupGracePeriod: 180000,
    requiresGpu: true,
  },
  'whisper': {
    serviceName: 'whisper',
    containerName: 'media-manager-whisper-1',
    healthEndpoint: 'http://whisper:5000/health',
    healthTimeout: 90000,
    startupGracePeriod: 60000,
    requiresGpu: true,
  },
  'joycaption': {
    serviceName: 'joycaption',
    containerName: 'media-manager-joycaption-1',
    healthEndpoint: 'http://joycaption:8080/health',
    healthTimeout: 150000,
    startupGracePeriod: 120000,
    requiresGpu: true,
  },
  'scene-detection': {
    serviceName: 'scene-detection',
    containerName: 'media-manager-scene-detection-1',
    healthEndpoint: 'http://scene-detection:5004/health',
    healthTimeout: 90000,
    startupGracePeriod: 60000,
    requiresGpu: false,
  },
  // Fast pipeline services
  'transnetv2': {
    serviceName: 'transnetv2',
    containerName: 'media-manager-transnetv2-1',
    healthEndpoint: 'http://transnetv2:5005/health',
    healthTimeout: 120000,
    startupGracePeriod: 60000,
    requiresGpu: true,
  },
  'clip-embeddings': {
    serviceName: 'clip-embeddings',
    containerName: 'media-manager-clip-embeddings-1',
    healthEndpoint: 'http://clip-embeddings:5006/health',
    healthTimeout: 120000,
    startupGracePeriod: 60000,
    requiresGpu: true,
  },
};

export type AIServiceName = keyof typeof AI_CONTAINERS;

export interface ContainerStatus {
  exists: boolean;
  running: boolean;
  healthy: boolean;
  state?: string;
  error?: string;
}

export interface EnsureResult {
  success: boolean;
  wasStarted: boolean;
  timeToHealthyMs?: number;
  error?: string;
}

/**
 * Check if Docker is available
 */
export async function isDockerAvailable(): Promise<boolean> {
  try {
    await docker.ping();
    return true;
  } catch {
    console.warn('[ContainerManager] Docker not available');
    return false;
  }
}

/**
 * Get the status of a container
 */
export async function getContainerStatus(serviceName: AIServiceName): Promise<ContainerStatus> {
  const config = AI_CONTAINERS[serviceName];
  if (!config) {
    return { exists: false, running: false, healthy: false, error: `Unknown service: ${serviceName}` };
  }

  try {
    const container = docker.getContainer(config.containerName);
    const info = await container.inspect();

    const running = info.State.Running ?? false;
    const healthy = info.State.Health?.Status === 'healthy';

    return {
      exists: true,
      running,
      healthy,
      state: info.State.Status,
    };
  } catch (err) {
    if ((err as { statusCode?: number }).statusCode === 404) {
      return { exists: false, running: false, healthy: false };
    }
    return {
      exists: false,
      running: false,
      healthy: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Start a container if not running
 */
export async function startContainer(serviceName: AIServiceName): Promise<boolean> {
  const config = AI_CONTAINERS[serviceName];
  if (!config) {
    console.error(`[ContainerManager] Unknown service: ${serviceName}`);
    return false;
  }

  try {
    const status = await getContainerStatus(serviceName);

    if (!status.exists) {
      console.warn(`[ContainerManager] Container ${config.containerName} does not exist. Run 'docker compose --profile ai up -d ${config.serviceName}' first.`);
      return false;
    }

    if (status.running) {
      console.log(`[ContainerManager] Container ${config.containerName} already running`);
      return true;
    }

    console.log(`[ContainerManager] Starting container ${config.containerName}...`);
    const container = docker.getContainer(config.containerName);
    await container.start();
    console.log(`[ContainerManager] Container ${config.containerName} started`);
    return true;
  } catch (err) {
    console.error(`[ContainerManager] Failed to start ${config.containerName}:`, err);
    return false;
  }
}

/**
 * Check if service is healthy via HTTP health endpoint
 * For containers without HTTP endpoints, checks if container is running
 */
async function checkServiceHealth(serviceName: AIServiceName): Promise<boolean> {
  const config = AI_CONTAINERS[serviceName];
  if (!config) return false;

  // For CLI-based containers without HTTP endpoints, running = healthy
  if (!config.healthEndpoint) {
    const status = await getContainerStatus(serviceName);
    return status.running;
  }

  try {
    const response = await fetch(config.healthEndpoint, {
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Wait for a container to become healthy
 */
export async function waitForHealthy(
  serviceName: AIServiceName,
  timeoutMs?: number
): Promise<boolean> {
  const config = AI_CONTAINERS[serviceName];
  if (!config) return false;

  const timeout = timeoutMs ?? config.healthTimeout;
  const startTime = Date.now();
  const pollInterval = 2000;

  console.log(`[ContainerManager] Waiting for ${serviceName} to be healthy (timeout: ${timeout / 1000}s)...`);

  while (Date.now() - startTime < timeout) {
    if (await checkServiceHealth(serviceName)) {
      console.log(`[ContainerManager] ${serviceName} is healthy (${Date.now() - startTime}ms)`);
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, pollInterval));
  }

  console.warn(`[ContainerManager] ${serviceName} not healthy after ${timeout / 1000}s`);
  return false;
}

/**
 * Ensure a container is running and healthy.
 * This is the main entry point for on-demand container management.
 */
export async function ensureContainerRunning(serviceName: AIServiceName): Promise<EnsureResult> {
  const startTime = Date.now();
  const config = AI_CONTAINERS[serviceName];

  if (!config) {
    return { success: false, wasStarted: false, error: `Unknown service: ${serviceName}` };
  }

  // If lifecycle disabled, just verify service is healthy (don't start/stop containers)
  if (DISABLE_LIFECYCLE) {
    const isHealthy = await checkServiceHealth(serviceName);
    if (isHealthy) {
      return { success: true, wasStarted: false };
    }
    return {
      success: false,
      wasStarted: false,
      error: `Service ${serviceName} not healthy. Container lifecycle disabled - ensure containers are running.`,
    };
  }

  // Check current status
  const status = await getContainerStatus(serviceName);

  // Already healthy - fast path
  if (status.running && status.healthy) {
    return { success: true, wasStarted: false };
  }

  // Already running but not healthy yet - wait for it
  if (status.running && !status.healthy) {
    console.log(`[ContainerManager] ${serviceName} is running but not healthy yet, waiting...`);
    const healthy = await waitForHealthy(serviceName);
    return {
      success: healthy,
      wasStarted: false,
      timeToHealthyMs: healthy ? Date.now() - startTime : undefined,
      error: healthy ? undefined : 'Container running but not healthy',
    };
  }

  // Not running - try to start
  if (!status.exists) {
    return {
      success: false,
      wasStarted: false,
      error: `Container does not exist. Create with: docker compose --profile ai up -d ${config.serviceName}`,
    };
  }

  // Start the container
  const started = await startContainer(serviceName);
  if (!started) {
    return {
      success: false,
      wasStarted: false,
      error: 'Failed to start container',
    };
  }

  // Wait for healthy
  const healthy = await waitForHealthy(serviceName);
  return {
    success: healthy,
    wasStarted: true,
    timeToHealthyMs: healthy ? Date.now() - startTime : undefined,
    error: healthy ? undefined : 'Container started but not healthy within timeout',
  };
}

/**
 * Ensure multiple containers are running and healthy.
 * Starts containers in parallel for efficiency.
 */
export async function ensureContainersRunning(
  serviceNames: AIServiceName[]
): Promise<Map<AIServiceName, EnsureResult>> {
  const results = new Map<AIServiceName, EnsureResult>();

  // Run all ensures in parallel
  const promises = serviceNames.map(async (name) => {
    const result = await ensureContainerRunning(name);
    results.set(name, result);
  });

  await Promise.all(promises);
  return results;
}

/**
 * Stop a container (useful for GPU memory management)
 */
export async function stopContainer(serviceName: AIServiceName): Promise<boolean> {
  const config = AI_CONTAINERS[serviceName];
  if (!config) return false;

  // If lifecycle disabled, don't stop containers
  if (DISABLE_LIFECYCLE) {
    console.log(`[ContainerManager] Lifecycle disabled - not stopping ${serviceName}`);
    return true;
  }

  try {
    const status = await getContainerStatus(serviceName);
    if (!status.running) {
      console.log(`[ContainerManager] ${serviceName} already stopped`);
      return true;
    }

    console.log(`[ContainerManager] Stopping ${config.containerName}...`);
    const container = docker.getContainer(config.containerName);
    await container.stop({ t: 10 });
    console.log(`[ContainerManager] ${config.containerName} stopped`);
    return true;
  } catch (err) {
    console.error(`[ContainerManager] Failed to stop ${serviceName}:`, err);
    return false;
  }
}

/**
 * Get all GPU AI services that could conflict with each other
 */
export function getGpuServices(): AIServiceName[] {
  return Object.entries(AI_CONTAINERS)
    .filter(([_, config]) => config.requiresGpu)
    .map(([name]) => name as AIServiceName);
}

/**
 * Get configuration for a service
 */
export function getServiceConfig(serviceName: AIServiceName): ContainerConfig | undefined {
  return AI_CONTAINERS[serviceName];
}
