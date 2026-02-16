/**
 * GPU Monitor Service
 *
 * Real-time GPU VRAM and utilization tracking using nvidia-smi.
 * Provides actual GPU metrics instead of estimates.
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import { db } from '../db/index.js';
import * as schema from '../db/schema.js';

const execAsync = promisify(exec);

export interface GPUProcess {
  pid: number;
  name: string;
  vramMb: number;
}

export interface GPUStatus {
  available: boolean;
  gpuName: string;
  vramUsedMb: number;
  vramTotalMb: number;
  vramFreeMb: number;
  gpuUtilization: number;
  gpuTemperature: number;
  activeProcesses: GPUProcess[];
  lastUpdated: Date;
}

class GPUMonitor {
  private cachedStatus: GPUStatus | null = null;
  private cacheExpiry = 5000; // 5 seconds
  private lastQuery = 0;
  private isNvidiaAvailable: boolean | null = null;
  private maxVramFallback = parseInt(process.env.MAX_GPU_VRAM || '6000');

  /**
   * Get current GPU status
   * Uses a 5-second cache to avoid spamming nvidia-smi
   */
  async getStatus(forceRefresh = false): Promise<GPUStatus> {
    const now = Date.now();

    // Return cached if valid and not forcing refresh
    if (!forceRefresh && this.cachedStatus && (now - this.lastQuery) < this.cacheExpiry) {
      return this.cachedStatus;
    }

    // Check if nvidia-smi was previously determined to be unavailable
    if (this.isNvidiaAvailable === false) {
      return this.getUnavailableStatus();
    }

    try {
      // Query nvidia-smi for GPU info
      const { stdout: infoOutput } = await execAsync(
        'nvidia-smi --query-gpu=name,memory.used,memory.total,memory.free,utilization.gpu,temperature.gpu --format=csv,noheader,nounits',
        { timeout: 5000 }
      );

      const parts = infoOutput.trim().split(',').map(s => s.trim());
      const [name, usedMb, totalMb, freeMb, utilization, temperature] = parts;

      // Query processes using GPU memory
      let activeProcesses: GPUProcess[] = [];
      try {
        const { stdout: processOutput } = await execAsync(
          'nvidia-smi --query-compute-apps=pid,process_name,used_memory --format=csv,noheader,nounits',
          { timeout: 5000 }
        );

        if (processOutput.trim()) {
          activeProcesses = processOutput.trim().split('\n').map(line => {
            const [pid, processName, usedMem] = line.split(',').map(s => s.trim());
            return {
              pid: parseInt(pid) || 0,
              name: processName || 'unknown',
              vramMb: parseInt(usedMem) || 0,
            };
          }).filter(p => p.pid > 0);
        }
      } catch {
        // No processes or query failed - that's fine
      }

      this.isNvidiaAvailable = true;
      this.cachedStatus = {
        available: true,
        gpuName: name || 'Unknown GPU',
        vramUsedMb: parseInt(usedMb) || 0,
        vramTotalMb: parseInt(totalMb) || this.maxVramFallback,
        vramFreeMb: parseInt(freeMb) || this.maxVramFallback,
        gpuUtilization: parseInt(utilization) || 0,
        gpuTemperature: parseInt(temperature) || 0,
        activeProcesses,
        lastUpdated: new Date(),
      };

      this.lastQuery = now;
      console.log(`[GPUMonitor] VRAM: ${this.cachedStatus.vramUsedMb}/${this.cachedStatus.vramTotalMb}MB (${this.cachedStatus.gpuUtilization}% util, ${this.cachedStatus.gpuTemperature}C)`);
      return this.cachedStatus;

    } catch (err) {
      // nvidia-smi not available or failed
      if (this.isNvidiaAvailable === null) {
        console.warn('[GPUMonitor] nvidia-smi not available, falling back to estimation mode');
      }
      this.isNvidiaAvailable = false;
      return this.getUnavailableStatus();
    }
  }

  /**
   * Get a fallback status when nvidia-smi is not available
   */
  private getUnavailableStatus(): GPUStatus {
    return {
      available: false,
      gpuName: 'N/A (nvidia-smi unavailable)',
      vramUsedMb: 0,
      vramTotalMb: this.maxVramFallback,
      vramFreeMb: this.maxVramFallback,
      gpuUtilization: 0,
      gpuTemperature: 0,
      activeProcesses: [],
      lastUpdated: new Date(),
    };
  }

  /**
   * Record a snapshot to the database for historical tracking
   */
  async recordSnapshot(pipelineId?: number, stepId?: number): Promise<void> {
    try {
      const status = await this.getStatus(true);

      await db.insert(schema.resourceSnapshots).values({
        gpuIndex: 0,
        gpuName: status.gpuName,
        vramUsedMb: status.vramUsedMb,
        vramTotalMb: status.vramTotalMb,
        gpuUtilization: status.gpuUtilization,
        gpuTemperature: status.gpuTemperature,
        activeProcesses: status.activeProcesses,
        pipelineId,
        stepId,
      });
    } catch (err) {
      console.error('[GPUMonitor] Failed to record snapshot:', err);
    }
  }

  /**
   * Check if resources are available for a task
   */
  async canAllocate(vramRequired: number): Promise<boolean> {
    const status = await this.getStatus();

    if (!status.available) {
      // Fallback to estimation mode - assume we can allocate
      // The jobQueueManager will handle actual constraints
      return true;
    }

    return status.vramFreeMb >= vramRequired;
  }

  /**
   * Get available VRAM in MB
   */
  async getAvailableVram(): Promise<number> {
    const status = await this.getStatus();
    return status.vramFreeMb;
  }

  /**
   * Check if nvidia-smi is available
   */
  async checkNvidiaAvailable(): Promise<boolean> {
    if (this.isNvidiaAvailable !== null) {
      return this.isNvidiaAvailable;
    }

    try {
      await execAsync('nvidia-smi --version', { timeout: 5000 });
      this.isNvidiaAvailable = true;
      return true;
    } catch {
      this.isNvidiaAvailable = false;
      return false;
    }
  }

  /**
   * Wait for VRAM to become available
   * Polls every 2 seconds until vramRequired is available or timeout
   */
  async waitForVram(vramRequired: number, timeoutMs = 300000): Promise<boolean> {
    const startTime = Date.now();
    const pollInterval = 2000;

    while (Date.now() - startTime < timeoutMs) {
      if (await this.canAllocate(vramRequired)) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, pollInterval));
    }

    return false;
  }

  /**
   * Clear the cache to force a fresh read
   */
  clearCache(): void {
    this.cachedStatus = null;
    this.lastQuery = 0;
  }
}

// Export singleton instance
export const gpuMonitor = new GPUMonitor();
