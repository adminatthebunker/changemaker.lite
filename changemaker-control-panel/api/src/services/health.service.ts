import { InstanceStatus, HealthStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import * as docker from './docker.service';
import { logger } from '../utils/logger';
import { createEvent } from './event.service';
import type { ContainerInfo } from './docker.service';

/**
 * Determine overall health status from container list.
 */
function determineHealth(containers: ContainerInfo[]): {
  status: HealthStatus;
  serviceStatus: Record<string, { state: string; health: string }>;
  totalServices: number;
  healthyServices: number;
} {
  if (containers.length === 0) {
    return { status: HealthStatus.UNKNOWN, serviceStatus: {}, totalServices: 0, healthyServices: 0 };
  }

  const serviceStatus: Record<string, { state: string; health: string }> = {};
  let healthyCount = 0;
  let runningCount = 0;

  for (const c of containers) {
    serviceStatus[c.service || c.name] = {
      state: c.state,
      health: c.health,
    };

    const isRunning = c.state === 'running';
    if (isRunning) runningCount++;

    // A service is "healthy" if it's running AND either has no health check or passes it
    const isHealthy = isRunning && (c.health === '' || c.health === 'healthy');
    if (isHealthy) healthyCount++;
  }

  const total = containers.length;
  let status: HealthStatus;

  if (healthyCount === total) {
    status = HealthStatus.HEALTHY;
  } else if (runningCount === 0) {
    status = HealthStatus.UNHEALTHY;
  } else if (healthyCount >= total / 2) {
    status = HealthStatus.DEGRADED;
  } else {
    status = HealthStatus.UNHEALTHY;
  }

  return { status, serviceStatus, totalServices: total, healthyServices: healthyCount };
}

/**
 * Check the health of a single instance. Returns the created HealthCheck record.
 */
export async function checkInstanceHealth(instanceId: string) {
  const instance = await prisma.instance.findUnique({ where: { id: instanceId } });
  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  if (instance.status !== InstanceStatus.RUNNING) {
    throw new Error(`Instance ${instance.slug} is not running (status: ${instance.status})`);
  }

  const startTime = Date.now();
  let containers: ContainerInfo[];

  try {
    containers = await docker.composePs(instance.basePath, instance.composeProject);
  } catch (err) {
    // If compose ps fails, record UNKNOWN status
    const healthCheck = await prisma.healthCheck.create({
      data: {
        instanceId,
        status: HealthStatus.UNKNOWN,
        serviceStatus: {},
        totalServices: 0,
        healthyServices: 0,
        responseTimeMs: Date.now() - startTime,
      },
    });

    await prisma.instance.update({
      where: { id: instanceId },
      data: { lastHealthCheck: new Date() },
    });

    logger.warn(`[health] ${instance.slug}: compose ps failed: ${(err as Error).message}`);
    return healthCheck;
  }

  const responseTimeMs = Date.now() - startTime;
  const { status, serviceStatus, totalServices, healthyServices } = determineHealth(containers);

  // Get the previous health check to detect transitions
  const previousCheck = await prisma.healthCheck.findFirst({
    where: { instanceId },
    orderBy: { checkedAt: 'desc' },
    select: { status: true },
  });

  const healthCheck = await prisma.healthCheck.create({
    data: {
      instanceId,
      status,
      serviceStatus,
      totalServices,
      healthyServices,
      responseTimeMs,
    },
  });

  await prisma.instance.update({
    where: { id: instanceId },
    data: { lastHealthCheck: new Date() },
  });

  // Create events on health transitions
  const previousStatus = previousCheck?.status;
  if (status !== previousStatus) {
    if (status === HealthStatus.UNHEALTHY) {
      createEvent(
        instanceId,
        'ERROR',
        'health_check',
        'Instance unhealthy',
        `${instance.slug}: ${healthyServices}/${totalServices} services healthy`,
        { serviceStatus, responseTimeMs }
      ).catch((e) => logger.warn(`[health] Failed to create event: ${(e as Error).message}`));
    } else if (status === HealthStatus.DEGRADED && previousStatus !== HealthStatus.UNHEALTHY) {
      createEvent(
        instanceId,
        'WARNING',
        'health_check',
        'Instance degraded',
        `${instance.slug}: ${healthyServices}/${totalServices} services healthy`,
        { serviceStatus, responseTimeMs }
      ).catch((e) => logger.warn(`[health] Failed to create event: ${(e as Error).message}`));
    }
  }

  // Detect crashed containers (exited with non-zero exit code)
  for (const c of containers) {
    if (c.state === 'exited' && c.exitCode !== 0) {
      createEvent(
        instanceId,
        'ERROR',
        'container',
        `Container crashed: ${c.service || c.name}`,
        `${c.service || c.name} exited with code ${c.exitCode}`,
        { service: c.service, container: c.name, exitCode: c.exitCode, status: c.status }
      ).catch((e) => logger.warn(`[health] Failed to create container event: ${(e as Error).message}`));
    }
  }

  return healthCheck;
}

/**
 * Check all running instances sequentially.
 */
export async function checkAllInstances(): Promise<void> {
  const instances = await prisma.instance.findMany({
    where: { status: InstanceStatus.RUNNING },
    select: { id: true, slug: true },
  });

  if (instances.length === 0) {
    logger.debug('[health] No running instances to check');
    return;
  }

  let healthy = 0;
  let degraded = 0;
  let unhealthy = 0;

  for (const inst of instances) {
    try {
      const check = await checkInstanceHealth(inst.id);
      if (check.status === HealthStatus.HEALTHY) healthy++;
      else if (check.status === HealthStatus.DEGRADED) degraded++;
      else unhealthy++;
    } catch (err) {
      logger.warn(`[health] Failed to check ${inst.slug}: ${(err as Error).message}`);
      unhealthy++;
    }
  }

  logger.info(
    `[health] Checked ${instances.length} instances: ${healthy} healthy, ${degraded} degraded, ${unhealthy} unhealthy`
  );
}

/**
 * Get paginated health history for an instance.
 */
export async function getHealthHistory(instanceId: string, page = 1, limit = 20) {
  const [data, total] = await Promise.all([
    prisma.healthCheck.findMany({
      where: { instanceId },
      orderBy: { checkedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.healthCheck.count({ where: { instanceId } }),
  ]);

  return { data, total, page, limit };
}

/**
 * Start the periodic health check scheduler.
 */
export function startHealthScheduler(intervalMs: number): NodeJS.Timeout | null {
  if (intervalMs <= 0) {
    logger.info('[health] Automated health checks disabled (interval=0)');
    return null;
  }

  logger.info(`[health] Starting health scheduler (interval: ${intervalMs}ms)`);

  // Run initial check after a short delay (let services start)
  setTimeout(() => {
    checkAllInstances().catch((err) =>
      logger.error(`[health] Initial check failed: ${(err as Error).message}`)
    );
  }, 10_000);

  return setInterval(() => {
    checkAllInstances().catch((err) =>
      logger.error(`[health] Scheduled check failed: ${(err as Error).message}`)
    );
  }, intervalMs);
}
