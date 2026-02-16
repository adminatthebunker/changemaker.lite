/**
 * Pipeline Manager Service
 *
 * Centralized orchestration for multi-step AI workflows.
 * Manages step dependencies, resource allocation, and progress reporting.
 */

import { db } from '../db/index.js';
import * as schema from '../db/schema.js';
import { eq, and, asc, lte } from 'drizzle-orm';
import { gpuMonitor } from './gpuMonitor.js';
import { ensureContainerRunning, type AIServiceName } from './containerManager.js';
import type {
  Pipeline, PipelineStep, PipelineStatus, PipelineStepStatus,
  ResourceCategory, PipelineStepType,
} from '../db/schema.js';
import type { StepCallbacks, PipelineSSEEvent, StageResult, PromptCallInfo } from './progressInterface.js';

// ============================================
// Step Executor Interface
// ============================================

/**
 * Interface that all step executors must implement
 */
export interface StepExecutor {
  /**
   * Execute the step with the given context
   */
  execute(
    step: PipelineStep,
    context: Record<string, unknown>,
    callbacks: StepCallbacks
  ): Promise<unknown>;

  /**
   * Estimate how long this step will take (in milliseconds)
   */
  estimateDuration(config: Record<string, unknown>): number;

  /**
   * Validate the step configuration
   */
  validate(config: Record<string, unknown>): { valid: boolean; errors: string[] };
}

/**
 * Step definition for creating pipelines
 */
export interface StepDefinition {
  name: string;
  stepType: PipelineStepType;
  dependsOn: string[]; // Names of previous steps
  config?: Record<string, unknown>;
  resourceCategory: ResourceCategory;
  vramRequired: number;
  requiredContainers: string[];
}

// ============================================
// Pipeline Manager Class
// ============================================

class PipelineManager {
  private stepExecutors = new Map<string, StepExecutor>();
  private pipelineSubscribers = new Map<number, Set<(event: PipelineSSEEvent) => void>>();
  private globalSubscribers = new Set<(event: PipelineSSEEvent) => void>();
  private isProcessing = false;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Heartbeat will be started when first pipeline is enqueued
  }

  // ============================================
  // Executor Registration
  // ============================================

  /**
   * Register a step executor for a given step type
   */
  registerExecutor(stepType: string, executor: StepExecutor): void {
    this.stepExecutors.set(stepType, executor);
    console.log(`[PipelineManager] Registered executor for step type: ${stepType}`);
  }

  /**
   * Check if an executor is registered for a step type
   */
  hasExecutor(stepType: string): boolean {
    return this.stepExecutors.has(stepType);
  }

  /**
   * Get all registered executor types
   */
  getRegisteredTypes(): string[] {
    return Array.from(this.stepExecutors.keys());
  }

  // ============================================
  // Pipeline Creation
  // ============================================

  /**
   * Create a pipeline from a template
   */
  async createPipelineFromTemplate(
    templateName: string,
    context: Record<string, unknown>,
    priority = 5
  ): Promise<Pipeline> {
    const template = await db.query.pipelineTemplates.findFirst({
      where: eq(schema.pipelineTemplates.name, templateName),
    });

    if (!template) {
      throw new Error(`Pipeline template '${templateName}' not found`);
    }

    return this.createPipeline(
      template.displayName,
      template.steps as StepDefinition[],
      context,
      priority
    );
  }

  /**
   * Create a custom pipeline from step definitions
   */
  async createPipeline(
    name: string,
    stepDefinitions: StepDefinition[],
    context: Record<string, unknown>,
    priority = 5
  ): Promise<Pipeline> {
    // Validate all step types have executors
    for (const step of stepDefinitions) {
      if (!this.stepExecutors.has(step.stepType)) {
        throw new Error(`No executor registered for step type '${step.stepType}'`);
      }
    }

    // Create pipeline record
    const [pipeline] = await db.insert(schema.pipelines).values({
      name,
      status: 'pending',
      priority,
      context,
      totalSteps: stepDefinitions.length,
    }).returning();

    // Create step records with resolved dependencies
    const stepNameToId = new Map<string, number>();

    for (let i = 0; i < stepDefinitions.length; i++) {
      const def = stepDefinitions[i];

      // Resolve dependency names to IDs
      const dependsOnIds = def.dependsOn
        .map(depName => stepNameToId.get(depName))
        .filter((id): id is number => id !== undefined);

      const [step] = await db.insert(schema.pipelineSteps).values({
        pipelineId: pipeline.id,
        name: def.name,
        stepType: def.stepType as PipelineStepType,
        sequenceOrder: i,
        dependsOn: dependsOnIds,
        resourceCategory: def.resourceCategory,
        vramRequired: def.vramRequired,
        requiredContainers: def.requiredContainers,
        config: def.config,
        status: 'pending',
      }).returning();

      stepNameToId.set(def.name, step.id);
    }

    // Update total VRAM required
    const totalVram = stepDefinitions.reduce((sum, s) => sum + s.vramRequired, 0);
    await db.update(schema.pipelines)
      .set({ totalVramRequired: totalVram })
      .where(eq(schema.pipelines.id, pipeline.id));

    console.log(`[PipelineManager] Created pipeline ${pipeline.id} (${name}) with ${stepDefinitions.length} steps`);
    return pipeline;
  }

  // ============================================
  // Pipeline Execution
  // ============================================

  /**
   * Enqueue a pipeline for execution
   */
  async enqueuePipeline(pipelineId: number): Promise<void> {
    await db.update(schema.pipelines)
      .set({
        status: 'queued',
        queuedAt: new Date(),
      })
      .where(eq(schema.pipelines.id, pipelineId));

    this.notifySubscribers(pipelineId, {
      type: 'pipeline_status',
      pipelineId,
      data: { status: 'queued' },
      timestamp: new Date().toISOString(),
    });

    // Start heartbeat if not running
    this.startHeartbeat();

    // Trigger processing
    await this.tryProcessNext();
  }

  /**
   * Main processing loop - try to start the next pipeline
   */
  async tryProcessNext(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      // Get next pipeline that can run
      const pipeline = await this.getNextRunnablePipeline();
      if (!pipeline) {
        this.isProcessing = false;
        return;
      }

      // Execute pipeline (don't await - let it run)
      this.executePipeline(pipeline.id).catch(err => {
        console.error(`[PipelineManager] Pipeline ${pipeline.id} execution error:`, err);
      });

    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Execute a single pipeline
   */
  private async executePipeline(pipelineId: number): Promise<void> {
    await db.update(schema.pipelines)
      .set({
        status: 'running',
        startedAt: new Date(),
        lastHeartbeat: new Date(),
      })
      .where(eq(schema.pipelines.id, pipelineId));

    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (!pipeline) return;

    this.notifySubscribers(pipelineId, {
      type: 'pipeline_status',
      pipelineId,
      data: { status: 'running' },
      timestamp: new Date().toISOString(),
    });

    console.log(`[PipelineManager] Starting pipeline ${pipelineId} (${pipeline.name})`);

    try {
      // Get all steps
      const steps = await db.select()
        .from(schema.pipelineSteps)
        .where(eq(schema.pipelineSteps.pipelineId, pipelineId))
        .orderBy(asc(schema.pipelineSteps.sequenceOrder));

      let completedSteps = 0;
      const maxIterations = steps.length * 10; // Safety limit
      let iterations = 0;

      // Execute steps respecting dependencies
      while (completedSteps < steps.length && iterations < maxIterations) {
        iterations++;

        // Refresh step statuses
        const currentSteps = await db.select()
          .from(schema.pipelineSteps)
          .where(eq(schema.pipelineSteps.pipelineId, pipelineId));

        // Count completed
        completedSteps = currentSteps.filter(s => s.status === 'completed').length;

        // Find executable steps (pending with met dependencies)
        const executableSteps = currentSteps.filter(step =>
          step.status === 'pending' &&
          this.areDependenciesMet(step, currentSteps)
        );

        if (executableSteps.length === 0) {
          // Check if any steps are still running
          const runningSteps = currentSteps.filter(s => s.status === 'running' || s.status === 'waiting_resource');
          if (runningSteps.length === 0) {
            // Check for failed steps
            const failedSteps = currentSteps.filter(s => s.status === 'failed');
            if (failedSteps.length > 0) {
              throw new Error(`Step '${failedSteps[0].name}' failed: ${failedSteps[0].error}`);
            }
            // All done or deadlock
            break;
          }
          // Wait for running steps
          await new Promise(resolve => setTimeout(resolve, 500));
          continue;
        }

        // Execute next step (sequentially for now)
        const step = executableSteps[0];
        await this.executeStep(step, pipeline.context || {});

        // Update pipeline progress
        const updatedCompletedSteps = completedSteps + 1;
        await db.update(schema.pipelines)
          .set({
            completedSteps: updatedCompletedSteps,
            progress: Math.round((updatedCompletedSteps / steps.length) * 100),
            currentStepId: step.id,
            lastHeartbeat: new Date(),
          })
          .where(eq(schema.pipelines.id, pipelineId));
      }

      // Pipeline complete
      await db.update(schema.pipelines)
        .set({
          status: 'completed',
          progress: 100,
          completedAt: new Date(),
        })
        .where(eq(schema.pipelines.id, pipelineId));

      this.notifySubscribers(pipelineId, {
        type: 'pipeline_status',
        pipelineId,
        data: { status: 'completed' },
        timestamp: new Date().toISOString(),
      });

      console.log(`[PipelineManager] Pipeline ${pipelineId} completed successfully`);

    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);

      await db.update(schema.pipelines)
        .set({
          status: 'failed',
          error,
          completedAt: new Date(),
        })
        .where(eq(schema.pipelines.id, pipelineId));

      this.notifySubscribers(pipelineId, {
        type: 'error',
        pipelineId,
        data: { error },
        timestamp: new Date().toISOString(),
      });

      console.error(`[PipelineManager] Pipeline ${pipelineId} failed:`, error);
    }

    // Try to start next pipeline
    setImmediate(() => this.tryProcessNext());
  }

  /**
   * Execute a single step
   */
  private async executeStep(step: PipelineStep, context: Record<string, unknown>): Promise<void> {
    const executor = this.stepExecutors.get(step.stepType);
    if (!executor) {
      throw new Error(`No executor for step type '${step.stepType}'`);
    }

    // Ensure required containers are running
    for (const containerName of (step.requiredContainers || [])) {
      const result = await ensureContainerRunning(containerName as AIServiceName);
      if (!result.success) {
        throw new Error(`Failed to start container '${containerName}': ${result.error}`);
      }
    }

    // Check GPU resources if needed
    if (step.resourceCategory !== 'cpu' && step.vramRequired > 0) {
      const gpuStatus = await gpuMonitor.getStatus();
      if (gpuStatus.available && gpuStatus.vramFreeMb < step.vramRequired) {
        // Update status to waiting
        await db.update(schema.pipelineSteps)
          .set({ status: 'waiting_resource' })
          .where(eq(schema.pipelineSteps.id, step.id));

        // Wait for resources
        const acquired = await gpuMonitor.waitForVram(step.vramRequired, 60000);
        if (!acquired) {
          throw new Error(`Timeout waiting for VRAM: need ${step.vramRequired}MB`);
        }
      }
    }

    // Update step status to running
    await db.update(schema.pipelineSteps)
      .set({
        status: 'running',
        startedAt: new Date(),
      })
      .where(eq(schema.pipelineSteps.id, step.id));

    this.notifySubscribers(step.pipelineId, {
      type: 'step_start',
      pipelineId: step.pipelineId,
      stepId: step.id,
      data: { name: step.name, stepType: step.stepType },
      timestamp: new Date().toISOString(),
    });

    const startTime = Date.now();

    // Create callbacks for progress reporting
    const callbacks: StepCallbacks = {
      onProgress: (percent, message) => {
        db.update(schema.pipelineSteps)
          .set({ progress: percent })
          .where(eq(schema.pipelineSteps.id, step.id))
          .catch(() => {});

        this.notifySubscribers(step.pipelineId, {
          type: 'step_progress',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: { percent, message },
          timestamp: new Date().toISOString(),
        });
      },
      onStageStart: (stageName, metadata) => {
        this.recordStepEvent(step.id, 'stage_start', { stageName, ...metadata });
        this.notifySubscribers(step.pipelineId, {
          type: 'stage_start',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: { stageName, ...metadata },
          timestamp: new Date().toISOString(),
        });
      },
      onStageComplete: (stageName, result) => {
        this.recordStepEvent(step.id, 'stage_complete', {
          stageName,
          durationMs: result.durationMs,
          model: result.model,
        });
        this.notifySubscribers(step.pipelineId, {
          type: 'stage_complete',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: { stageName, durationMs: result.durationMs },
          timestamp: new Date().toISOString(),
        });
      },
      onPromptCall: (call) => {
        this.recordStepEvent(step.id, 'prompt_call', call as unknown as Record<string, unknown>);
        this.notifySubscribers(step.pipelineId, {
          type: 'prompt_call',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: call as unknown as Record<string, unknown>,
          timestamp: new Date().toISOString(),
        });
      },
      onLog: (message) => {
        this.recordStepEvent(step.id, 'log', { message });
        this.notifySubscribers(step.pipelineId, {
          type: 'log',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: { message },
          timestamp: new Date().toISOString(),
        });
      },
      onWarning: (message) => {
        this.recordStepEvent(step.id, 'warning', { message });
        this.notifySubscribers(step.pipelineId, {
          type: 'warning',
          pipelineId: step.pipelineId,
          stepId: step.id,
          data: { message },
          timestamp: new Date().toISOString(),
        });
      },
    };

    try {
      // Record GPU snapshot before execution
      await gpuMonitor.recordSnapshot(step.pipelineId, step.id);

      // Execute the step
      const result = await executor.execute(step, context, callbacks);

      const durationMs = Date.now() - startTime;

      // Update step as completed
      await db.update(schema.pipelineSteps)
        .set({
          status: 'completed',
          progress: 100,
          result,
          completedAt: new Date(),
          durationMs,
        })
        .where(eq(schema.pipelineSteps.id, step.id));

      this.notifySubscribers(step.pipelineId, {
        type: 'step_complete',
        pipelineId: step.pipelineId,
        stepId: step.id,
        data: { name: step.name, durationMs },
        timestamp: new Date().toISOString(),
      });

      console.log(`[PipelineManager] Step '${step.name}' completed in ${durationMs}ms`);

    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);

      await db.update(schema.pipelineSteps)
        .set({
          status: 'failed',
          error,
          completedAt: new Date(),
          durationMs: Date.now() - startTime,
        })
        .where(eq(schema.pipelineSteps.id, step.id));

      console.error(`[PipelineManager] Step '${step.name}' failed:`, error);
      throw err;
    }
  }

  // ============================================
  // Helper Methods
  // ============================================

  /**
   * Check if step dependencies are met
   */
  private areDependenciesMet(step: PipelineStep, allSteps: PipelineStep[]): boolean {
    const dependsOn = step.dependsOn || [];
    if (dependsOn.length === 0) return true;

    return dependsOn.every(depId => {
      const depStep = allSteps.find(s => s.id === depId);
      return depStep?.status === 'completed';
    });
  }

  /**
   * Get next pipeline that can run based on resource availability
   */
  private async getNextRunnablePipeline(): Promise<Pipeline | null> {
    // Get queued pipelines ordered by priority
    const pipelines = await db.select()
      .from(schema.pipelines)
      .where(eq(schema.pipelines.status, 'queued'))
      .orderBy(asc(schema.pipelines.priority), asc(schema.pipelines.queuedAt))
      .limit(10);

    if (pipelines.length === 0) return null;

    // For now, just return the first one
    // Could enhance with resource checking later
    return pipelines[0];
  }

  /**
   * Record a step event for observability
   */
  private async recordStepEvent(stepId: number, eventType: string, eventData: Record<string, unknown>): Promise<void> {
    try {
      await db.insert(schema.pipelineStepEvents).values({
        stepId,
        eventType,
        eventData,
      });
    } catch (err) {
      console.error(`[PipelineManager] Failed to record step event:`, err);
    }
  }

  // ============================================
  // SSE Subscriptions
  // ============================================

  /**
   * Subscribe to events for a specific pipeline
   */
  subscribe(pipelineId: number, callback: (event: PipelineSSEEvent) => void): () => void {
    if (!this.pipelineSubscribers.has(pipelineId)) {
      this.pipelineSubscribers.set(pipelineId, new Set());
    }
    this.pipelineSubscribers.get(pipelineId)!.add(callback);

    return () => {
      this.pipelineSubscribers.get(pipelineId)?.delete(callback);
    };
  }

  /**
   * Subscribe to all pipeline events (for dashboard)
   */
  subscribeGlobal(callback: (event: PipelineSSEEvent) => void): () => void {
    this.globalSubscribers.add(callback);
    return () => {
      this.globalSubscribers.delete(callback);
    };
  }

  /**
   * Notify all subscribers of an event
   */
  private notifySubscribers(pipelineId: number, event: PipelineSSEEvent): void {
    // Pipeline-specific subscribers
    this.pipelineSubscribers.get(pipelineId)?.forEach(cb => {
      try {
        cb(event);
      } catch (err) {
        console.error('[PipelineManager] Subscriber error:', err);
      }
    });

    // Global subscribers (for dashboard)
    this.globalSubscribers.forEach(cb => {
      try {
        cb(event);
      } catch (err) {
        console.error('[PipelineManager] Global subscriber error:', err);
      }
    });
  }

  // ============================================
  // Crash Recovery
  // ============================================

  /**
   * Start the heartbeat interval for crash detection
   */
  private startHeartbeat(): void {
    if (this.heartbeatInterval) return;

    this.heartbeatInterval = setInterval(async () => {
      try {
        // Update heartbeat for running pipelines managed by this instance
        await db.update(schema.pipelines)
          .set({ lastHeartbeat: new Date() })
          .where(eq(schema.pipelines.status, 'running'));

        // Detect stale pipelines (no heartbeat for 2 minutes)
        const staleTime = new Date(Date.now() - 2 * 60 * 1000);
        const stalePipelines = await db.select()
          .from(schema.pipelines)
          .where(and(
            eq(schema.pipelines.status, 'running'),
            lte(schema.pipelines.lastHeartbeat, staleTime)
          ));

        for (const pipeline of stalePipelines) {
          console.warn(`[PipelineManager] Detected stale pipeline ${pipeline.id}, attempting recovery`);

          // Check retry count
          if ((pipeline.retryCount || 0) < (pipeline.maxRetries || 3)) {
            await db.update(schema.pipelines)
              .set({
                status: 'queued',
                retryCount: (pipeline.retryCount || 0) + 1,
              })
              .where(eq(schema.pipelines.id, pipeline.id));

            // Also reset any running steps to pending
            await db.update(schema.pipelineSteps)
              .set({ status: 'pending' })
              .where(and(
                eq(schema.pipelineSteps.pipelineId, pipeline.id),
                eq(schema.pipelineSteps.status, 'running')
              ));
          } else {
            await db.update(schema.pipelines)
              .set({
                status: 'failed',
                error: 'Pipeline stalled and exceeded max retries',
                completedAt: new Date(),
              })
              .where(eq(schema.pipelines.id, pipeline.id));
          }
        }
      } catch (err) {
        console.error('[PipelineManager] Heartbeat error:', err);
      }
    }, 30000); // Every 30 seconds
  }

  /**
   * Sync state from database on startup
   */
  async syncFromDatabase(): Promise<void> {
    console.log('[PipelineManager] Syncing from database...');

    // Re-queue any pipelines that were running when server crashed
    const runningPipelines = await db.select()
      .from(schema.pipelines)
      .where(eq(schema.pipelines.status, 'running'));

    for (const pipeline of runningPipelines) {
      console.log(`[PipelineManager] Found running pipeline ${pipeline.id}, re-queuing...`);
      await db.update(schema.pipelines)
        .set({ status: 'queued' })
        .where(eq(schema.pipelines.id, pipeline.id));

      // Reset running steps to pending
      await db.update(schema.pipelineSteps)
        .set({ status: 'pending' })
        .where(and(
          eq(schema.pipelineSteps.pipelineId, pipeline.id),
          eq(schema.pipelineSteps.status, 'running')
        ));
    }

    // Start heartbeat
    this.startHeartbeat();

    // Start processing
    await this.tryProcessNext();

    console.log(`[PipelineManager] Sync complete, ${runningPipelines.length} pipelines re-queued`);
  }

  // ============================================
  // Pipeline Management
  // ============================================

  /**
   * Cancel a pipeline
   */
  async cancelPipeline(pipelineId: number): Promise<void> {
    await db.update(schema.pipelines)
      .set({
        status: 'cancelled',
        completedAt: new Date(),
      })
      .where(eq(schema.pipelines.id, pipelineId));

    // Mark pending/running steps as skipped
    await db.update(schema.pipelineSteps)
      .set({ status: 'skipped' })
      .where(and(
        eq(schema.pipelineSteps.pipelineId, pipelineId),
        eq(schema.pipelineSteps.status, 'pending')
      ));

    this.notifySubscribers(pipelineId, {
      type: 'pipeline_status',
      pipelineId,
      data: { status: 'cancelled' },
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Pause a pipeline (only affects queued pipelines)
   */
  async pausePipeline(pipelineId: number): Promise<void> {
    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (pipeline?.status === 'queued') {
      await db.update(schema.pipelines)
        .set({ status: 'paused' })
        .where(eq(schema.pipelines.id, pipelineId));

      this.notifySubscribers(pipelineId, {
        type: 'pipeline_status',
        pipelineId,
        data: { status: 'paused' },
        timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * Resume a paused pipeline
   */
  async resumePipeline(pipelineId: number): Promise<void> {
    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (pipeline?.status === 'paused') {
      await this.enqueuePipeline(pipelineId);
    }
  }

  /**
   * Get pipeline with all steps
   */
  async getPipelineWithSteps(pipelineId: number): Promise<{ pipeline: Pipeline; steps: PipelineStep[] } | null> {
    const pipeline = await db.query.pipelines.findFirst({
      where: eq(schema.pipelines.id, pipelineId),
    });

    if (!pipeline) return null;

    const steps = await db.select()
      .from(schema.pipelineSteps)
      .where(eq(schema.pipelineSteps.pipelineId, pipelineId))
      .orderBy(asc(schema.pipelineSteps.sequenceOrder));

    return { pipeline, steps };
  }
}

// Export singleton instance
export const pipelineManager = new PipelineManager();
