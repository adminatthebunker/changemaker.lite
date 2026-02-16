/**
 * Job Queue Manager - GPU Resource Management
 *
 * Manages job execution to prevent GPU memory exhaustion.
 * Only one GPU job (AI or encoding) can run at a time due to 6GB VRAM limit.
 *
 * Now integrates with gpuMonitor for real VRAM tracking when nvidia-smi is available.
 */

import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq, asc, desc, and, inArray } from 'drizzle-orm';
import type { JobType, ResourceCategory, JobStatus } from '../db/schema.js';
import { gpuMonitor } from './gpuMonitor.js';

// Resource configuration for each job type
export interface ResourceConfig {
  category: ResourceCategory;
  maxConcurrent: number;
  vramRequired: number;
  exclusiveWith: ResourceCategory[];
}

// Complete resource configuration map
export const RESOURCE_CONFIG: Record<JobType, ResourceConfig> = {
  // GPU AI jobs - all mutually exclusive (only 1 at a time)
  digest: { category: 'gpu_ai', maxConcurrent: 1, vramRequired: 5000, exclusiveWith: ['gpu_encode'] },
  digest_generate: { category: 'gpu_ai', maxConcurrent: 1, vramRequired: 4000, exclusiveWith: ['gpu_encode'] },
  tag_generation: { category: 'gpu_ai', maxConcurrent: 1, vramRequired: 4000, exclusiveWith: ['gpu_encode'] },

  // GPU Encode jobs - NVENC encoding, exclusive with AI
  clip_generate: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  clip_extract_only: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  scene_extract: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  quickie_generate: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 1500, exclusiveWith: ['gpu_ai'] },
  reencode_streaming: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  compile_random: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 1500, exclusiveWith: ['gpu_ai'] },
  compile_quad: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  compile_quad_horizontal: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  compile_triple_vertical: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  compile_mega: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },
  compile_gif: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 1500, exclusiveWith: ['gpu_ai'] },
  generate_gif: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 1500, exclusiveWith: ['gpu_ai'] },
  compilation: { category: 'gpu_encode', maxConcurrent: 1, vramRequired: 2000, exclusiveWith: ['gpu_ai'] },

  // CPU jobs - can run in parallel with each other (not exclusive with GPU)
  scan: { category: 'cpu', maxConcurrent: 2, vramRequired: 0, exclusiveWith: [] },
  public_scan: { category: 'cpu', maxConcurrent: 2, vramRequired: 0, exclusiveWith: [] },
  organize: { category: 'cpu', maxConcurrent: 4, vramRequired: 0, exclusiveWith: [] },
  organize_studio: { category: 'cpu', maxConcurrent: 4, vramRequired: 0, exclusiveWith: [] },
  fetch: { category: 'cpu', maxConcurrent: 3, vramRequired: 0, exclusiveWith: [] },
  auto_organize_publish: { category: 'cpu', maxConcurrent: 1, vramRequired: 0, exclusiveWith: [] },
};

// Queue status for API response
export interface QueueStatus {
  vramUsed: number;
  vramTotal: number;
  vramFree: number;
  gpuAvailable: boolean;
  gpuName: string;
  gpuUtilization: number;
  gpuTemperature: number;
  runningJobs: Array<{
    id: number;
    type: string;
    category: ResourceCategory;
    vramRequired: number;
  }>;
  queuedJobs: Array<{
    id: number;
    type: string;
    category: ResourceCategory;
    position: number;
    waitingReason: string | null;
  }>;
  categories: Record<ResourceCategory, {
    running: number;
    maxConcurrent: number;
    queued: number;
  }>;
}

type ExecuteJobFn = (jobId: number) => void;

class JobQueueManager {
  private running = new Map<ResourceCategory, Set<number>>();
  private totalVramUsed = 0;
  private maxVram = parseInt(process.env.MAX_GPU_VRAM || '6000'); // RTX 4050 has 6GB
  private executeJobFn: ExecuteJobFn | null = null;
  private isProcessing = false;

  constructor() {
    // Initialize category sets
    this.running.set('gpu_ai', new Set());
    this.running.set('gpu_encode', new Set());
    this.running.set('cpu', new Set());
  }

  /**
   * Register the job execution function (called from jobs.ts to avoid circular imports)
   */
  setExecuteJobFn(fn: ExecuteJobFn): void {
    this.executeJobFn = fn;
  }

  /**
   * Add a job to the queue and try to start it
   */
  async enqueue(jobId: number): Promise<void> {
    const job = await db.query.jobs.findFirst({ where: eq(schema.jobs.id, jobId) });
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    const config = RESOURCE_CONFIG[job.type as JobType];
    if (!config) {
      console.warn(`[JobQueue] Unknown job type: ${job.type}, defaulting to CPU`);
    }

    const category = config?.category || 'cpu';
    const vramRequired = config?.vramRequired || 0;

    // Update job with resource info and queued status
    await db.update(schema.jobs)
      .set({
        status: 'queued' as JobStatus,
        resourceCategory: category,
        vramRequired: vramRequired,
        waitingReason: null,
      })
      .where(eq(schema.jobs.id, jobId));

    console.log(`[JobQueue] Job ${jobId} (${job.type}) enqueued in category ${category}`);

    // Try to start queued jobs
    await this.tryStart();
  }

  /**
   * Try to start queued jobs that have available resources
   */
  async tryStart(): Promise<void> {
    // Prevent concurrent processing
    if (this.isProcessing) {
      return;
    }
    this.isProcessing = true;

    try {
      // Get all queued jobs ordered by priority (desc) and creation time (asc)
      const queuedJobs = await db.select()
        .from(schema.jobs)
        .where(eq(schema.jobs.status, 'queued'))
        .orderBy(desc(schema.jobs.priority), asc(schema.jobs.createdAt));

      let position = 1;
      for (const job of queuedJobs) {
        const config = RESOURCE_CONFIG[job.type as JobType];
        if (!config) continue;

        const canStart = this.canStartJob(job.type as JobType, config);

        if (canStart) {
          await this.startJob(job.id, job.type as JobType, config);
        } else {
          // Update waiting reason and position
          const reason = this.getWaitingReason(job.type as JobType, config);
          await db.update(schema.jobs)
            .set({
              queuePosition: position,
              waitingReason: reason,
            })
            .where(eq(schema.jobs.id, job.id));
          position++;
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Check if a job can start based on resource constraints
   */
  private canStartJob(jobType: JobType, config: ResourceConfig): boolean {
    // Check category concurrency limit
    const categoryRunning = this.running.get(config.category)?.size || 0;
    if (categoryRunning >= config.maxConcurrent) {
      return false;
    }

    // Check exclusive categories (GPU AI vs GPU Encode)
    for (const exclusiveCat of config.exclusiveWith) {
      const exclusiveRunning = this.running.get(exclusiveCat)?.size || 0;
      if (exclusiveRunning > 0) {
        return false;
      }
    }

    // Check VRAM budget (use in-memory tracking for synchronous check)
    // Actual GPU metrics are checked asynchronously in getQueueStatus
    if (this.totalVramUsed + config.vramRequired > this.maxVram) {
      return false;
    }

    return true;
  }

  /**
   * Check if a job can start based on resource constraints (async version with real GPU metrics)
   */
  async canStartJobAsync(jobType: JobType, config: ResourceConfig): Promise<boolean> {
    // First check synchronous constraints
    if (!this.canStartJob(jobType, config)) {
      return false;
    }

    // Then check actual GPU VRAM if available
    if (config.vramRequired > 0) {
      const gpuStatus = await gpuMonitor.getStatus();
      if (gpuStatus.available) {
        // Use actual GPU metrics
        if (gpuStatus.vramFreeMb < config.vramRequired) {
          console.log(`[JobQueue] Job ${jobType} needs ${config.vramRequired}MB VRAM, only ${gpuStatus.vramFreeMb}MB available`);
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Start a job and reserve its resources
   */
  private async startJob(jobId: number, jobType: JobType, config: ResourceConfig): Promise<void> {
    // Reserve resources
    this.running.get(config.category)!.add(jobId);
    this.totalVramUsed += config.vramRequired;

    console.log(`[JobQueue] Starting job ${jobId} (${jobType}) - VRAM: ${this.totalVramUsed}/${this.maxVram}MB`);

    // Update job status
    await db.update(schema.jobs)
      .set({
        queuePosition: null,
        waitingReason: null,
      })
      .where(eq(schema.jobs.id, jobId));

    // Execute the job
    if (this.executeJobFn) {
      setImmediate(() => this.executeJobFn!(jobId));
    } else {
      console.error(`[JobQueue] No execute function registered for job ${jobId}`);
    }
  }

  /**
   * Release resources when a job completes
   */
  async onJobComplete(jobId: number): Promise<void> {
    // Find job to get its resource info
    const job = await db.query.jobs.findFirst({ where: eq(schema.jobs.id, jobId) });

    if (job) {
      const config = RESOURCE_CONFIG[job.type as JobType];
      if (config) {
        // Release resources
        this.running.get(config.category)?.delete(jobId);
        this.totalVramUsed = Math.max(0, this.totalVramUsed - config.vramRequired);
        console.log(`[JobQueue] Job ${jobId} (${job.type}) completed - VRAM: ${this.totalVramUsed}/${this.maxVram}MB`);
      }
    } else {
      // Job not found in DB - search and release from in-memory state
      console.warn(`[JobQueue] Job ${jobId} not found in DB, searching in-memory state...`);
      this.forceReleaseJob(jobId);
    }

    // Try to start next jobs in queue
    await this.tryStart();
  }

  /**
   * Force release a job from in-memory tracking (used when job is deleted)
   */
  private forceReleaseJob(jobId: number): void {
    for (const [category, runningSet] of this.running.entries()) {
      if (runningSet.has(jobId)) {
        runningSet.delete(jobId);
        // We don't know exact VRAM, so estimate based on category
        const vramEstimate = category === 'gpu_ai' ? 4000 : category === 'gpu_encode' ? 2000 : 0;
        this.totalVramUsed = Math.max(0, this.totalVramUsed - vramEstimate);
        console.log(`[JobQueue] Force-released job ${jobId} from ${category} - VRAM: ${this.totalVramUsed}/${this.maxVram}MB`);
        return;
      }
    }
    console.log(`[JobQueue] Job ${jobId} was not tracked in running state`);
  }

  /**
   * Resync in-memory state from database (call after unexpected state)
   */
  async resync(): Promise<void> {
    console.log('[JobQueue] Resyncing from database...');
    await this.syncFromDatabase();
  }

  /**
   * Generate a human-readable waiting reason
   */
  private getWaitingReason(jobType: JobType, config: ResourceConfig): string {
    // Check which constraint is blocking
    const categoryRunning = this.running.get(config.category)?.size || 0;
    if (categoryRunning >= config.maxConcurrent) {
      const categoryLabel = this.getCategoryLabel(config.category);
      return `Waiting for ${categoryLabel} slot (${categoryRunning}/${config.maxConcurrent} running)`;
    }

    for (const exclusiveCat of config.exclusiveWith) {
      const exclusiveRunning = this.running.get(exclusiveCat)?.size || 0;
      if (exclusiveRunning > 0) {
        const exclusiveLabel = this.getCategoryLabel(exclusiveCat);
        return `Waiting for ${exclusiveLabel} job to complete`;
      }
    }

    if (this.totalVramUsed + config.vramRequired > this.maxVram) {
      const available = this.maxVram - this.totalVramUsed;
      return `Waiting for GPU memory (need ${config.vramRequired}MB, ${available}MB available)`;
    }

    return 'Waiting in queue';
  }

  /**
   * Get a human-readable label for a resource category
   */
  private getCategoryLabel(category: ResourceCategory): string {
    switch (category) {
      case 'gpu_ai': return 'AI';
      case 'gpu_encode': return 'encoding';
      case 'cpu': return 'CPU';
      default: return category;
    }
  }

  /**
   * Get current queue status for API endpoint
   */
  async getQueueStatus(): Promise<QueueStatus> {
    // Get actual GPU metrics
    const gpuStatus = await gpuMonitor.getStatus();

    // Get running jobs
    const runningJobs = await db.select()
      .from(schema.jobs)
      .where(eq(schema.jobs.status, 'running'));

    // Get queued jobs
    const queuedJobs = await db.select()
      .from(schema.jobs)
      .where(eq(schema.jobs.status, 'queued'))
      .orderBy(desc(schema.jobs.priority), asc(schema.jobs.createdAt));

    // Build category stats
    const categories: Record<ResourceCategory, { running: number; maxConcurrent: number; queued: number }> = {
      gpu_ai: { running: 0, maxConcurrent: 1, queued: 0 },
      gpu_encode: { running: 0, maxConcurrent: 1, queued: 0 },
      cpu: { running: 0, maxConcurrent: 4, queued: 0 },
    };

    for (const job of runningJobs) {
      const cat = (job.resourceCategory as ResourceCategory) || 'cpu';
      if (categories[cat]) {
        categories[cat].running++;
      }
    }

    for (const job of queuedJobs) {
      const cat = (job.resourceCategory as ResourceCategory) || 'cpu';
      if (categories[cat]) {
        categories[cat].queued++;
      }
    }

    return {
      // Use actual GPU metrics if available, otherwise fall back to estimation
      vramUsed: gpuStatus.available ? gpuStatus.vramUsedMb : this.totalVramUsed,
      vramTotal: gpuStatus.available ? gpuStatus.vramTotalMb : this.maxVram,
      vramFree: gpuStatus.available ? gpuStatus.vramFreeMb : (this.maxVram - this.totalVramUsed),
      gpuAvailable: gpuStatus.available,
      gpuName: gpuStatus.gpuName,
      gpuUtilization: gpuStatus.gpuUtilization,
      gpuTemperature: gpuStatus.gpuTemperature,
      runningJobs: runningJobs.map(job => ({
        id: job.id,
        type: job.type,
        category: (job.resourceCategory as ResourceCategory) || 'cpu',
        vramRequired: job.vramRequired || 0,
      })),
      queuedJobs: queuedJobs.map((job, idx) => ({
        id: job.id,
        type: job.type,
        category: (job.resourceCategory as ResourceCategory) || 'cpu',
        position: idx + 1,
        waitingReason: job.waitingReason,
      })),
      categories,
    };
  }

  /**
   * Sync running state from database on startup (in case of restart)
   */
  async syncFromDatabase(): Promise<void> {
    // Clear current state
    this.running.get('gpu_ai')?.clear();
    this.running.get('gpu_encode')?.clear();
    this.running.get('cpu')?.clear();
    this.totalVramUsed = 0;

    // Get running jobs from database
    const runningJobs = await db.select()
      .from(schema.jobs)
      .where(eq(schema.jobs.status, 'running'));

    for (const job of runningJobs) {
      const config = RESOURCE_CONFIG[job.type as JobType];
      if (config) {
        this.running.get(config.category)?.add(job.id);
        this.totalVramUsed += config.vramRequired;
      }
    }

    console.log(`[JobQueue] Synced from database: ${runningJobs.length} running jobs, ${this.totalVramUsed}MB VRAM used`);

    // Process any queued jobs
    await this.tryStart();
  }

  /**
   * Check if queue manager is disabled via environment variable
   */
  isDisabled(): boolean {
    return process.env.DISABLE_JOB_QUEUE === 'true';
  }

  /**
   * Get the GPU monitor for direct access to GPU metrics
   */
  getGpuMonitor() {
    return gpuMonitor;
  }
}

// Export singleton instance
export const jobQueueManager = new JobQueueManager();
