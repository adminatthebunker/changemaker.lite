import { exec } from 'child_process';
import { promisify } from 'util';
import { request as httpRequest } from 'http';
import { logger } from '../utils/logger';

const execAsync = promisify(exec);
const DOCKER_SOCKET = '/var/run/docker.sock';

interface DockerContainerStatus {
  running: boolean;
  status: string;
  exitCode?: number;
  error?: string;
}

/**
 * Make a request to the Docker Engine API over Unix socket.
 */
function dockerRequest(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const options = {
      socketPath: DOCKER_SOCKET,
      path,
      method,
      headers: body
        ? { 'Content-Type': 'application/json' }
        : undefined,
    };

    const req = httpRequest(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode || 0,
          body: Buffer.concat(chunks).toString(),
        });
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

/**
 * Check if a container is running via Docker API.
 */
async function getContainerStatus(containerName: string): Promise<DockerContainerStatus> {
  try {
    const response = await dockerRequest('GET', `/containers/${containerName}/json`);

    if (response.statusCode === 404) {
      return { running: false, status: 'not_found', error: 'Container not found' };
    }

    if (response.statusCode !== 200) {
      return { running: false, status: 'error', error: response.body };
    }

    const data = JSON.parse(response.body);
    return {
      running: data.State?.Running === true,
      status: data.State?.Status || 'unknown',
      exitCode: data.State?.ExitCode,
    };
  } catch (err) {
    logger.error(`Failed to check container status: ${containerName}`, err);
    return { running: false, status: 'error', error: (err as Error).message };
  }
}

/**
 * Restart/recreate a container using docker compose.
 * This ensures environment variables are picked up.
 */
async function restartContainer(containerName: string): Promise<{ success: boolean; output: string }> {
  try {
    // Use docker compose to recreate the container with updated env vars
    // -d = detached mode, service name is 'newt' in docker-compose.yml
    const { stdout, stderr } = await execAsync('docker compose up -d newt', {
      cwd: '/app', // Assuming docker-compose.yml is in /app
      timeout: 30000, // 30 second timeout
    });

    const output = stdout + stderr;
    logger.info(`Container restart output: ${output}`);

    return { success: true, output };
  } catch (err) {
    const error = err as { stdout?: string; stderr?: string; message: string };
    const output = (error.stdout || '') + (error.stderr || '') + error.message;
    logger.error(`Failed to restart container: ${containerName}`, err);
    return { success: false, output };
  }
}

export const dockerService = {
  getContainerStatus,
  restartContainer,
};
