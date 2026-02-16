/**
 * CLIP Embeddings Service
 *
 * HTTP client for the CLIP visual embeddings service.
 * Used for visual similarity measurement and diversity scoring
 * to select diverse, representative clips without LLM calls.
 *
 * Integrates with container manager for on-demand startup and VRAM orchestration.
 */

import { ensureContainerRunning, stopContainer, type AIServiceName } from './containerManager.js';

const CLIP_URL = process.env.CLIP_EMBEDDINGS_URL || 'http://clip-embeddings:5006';
const CLIP_ENABLED = process.env.CLIP_EMBEDDINGS_ENABLED !== 'false';
const DEFAULT_TIMEOUT = 60000; // 1 minute
const SERVICE_NAME: AIServiceName = 'clip-embeddings';
const CLIP_FRAME_BATCH_SIZE = parseInt(process.env.CLIP_FRAME_BATCH_SIZE || '256', 10);

export interface ClipEmbeddingsConfig {
  baseUrl: string;
  enabled: boolean;
  timeout: number;
}

export interface ClipEmbeddingResult {
  embedding: number[];  // 512-D vector (ViT-B/32) or 768-D (ViT-L)
  dimensions: number;
}

export interface ClipBatchEmbeddingResult {
  embeddings: (number[] | null)[];  // Array of embeddings (null for failed)
  dimensions: number;
  total: number;
  successful: number;
  failed: { index: number; error: string }[] | null;
}

export interface ClipDiversityResult {
  diversityScore: number;     // 0-1 (1 = very different, 0 = identical)
  nearestSimilarity: number;  // Similarity to most similar selected frame
  nearestIndex: number | null;
}

export interface ClipClusterResult {
  representatives: number[];  // Indices of diverse representative frames
  clusters: number[];         // Cluster assignment for each frame
  numClusters: number;
}

export interface ClipHealth {
  status: string;
  model: string;
  device: string;
  embeddingDim: number;
}

/**
 * Get default CLIP embeddings configuration
 */
export function getClipEmbeddingsConfig(): ClipEmbeddingsConfig {
  return {
    baseUrl: CLIP_URL,
    enabled: CLIP_ENABLED,
    timeout: DEFAULT_TIMEOUT,
  };
}

/**
 * Ensure CLIP embeddings container is running and healthy.
 * Call this before making requests to the service.
 *
 * @returns true if service is ready, false otherwise
 */
export async function ensureClipEmbeddingsRunning(): Promise<boolean> {
  const config = getClipEmbeddingsConfig();

  if (!config.enabled) {
    console.log('[CLIP] Service disabled in config');
    return false;
  }

  console.log('[CLIP] Ensuring container is running...');
  const result = await ensureContainerRunning(SERVICE_NAME);

  if (!result.success) {
    console.error('[CLIP] Failed to start container:', result.error);
    return false;
  }

  if (result.wasStarted) {
    console.log(`[CLIP] Container started (${result.timeToHealthyMs}ms to healthy)`);
  }

  return true;
}

/**
 * Stop CLIP embeddings container to free GPU VRAM.
 * Call this after processing is complete if VRAM is needed elsewhere.
 */
export async function stopClipEmbeddings(): Promise<void> {
  console.log('[CLIP] Stopping container to free VRAM...');
  await stopContainer(SERVICE_NAME);
}

/**
 * Check if CLIP embeddings service is healthy
 */
export async function checkClipHealth(): Promise<ClipHealth | null> {
  const config = getClipEmbeddingsConfig();

  if (!config.enabled) {
    return null;
  }

  try {
    const response = await fetch(`${config.baseUrl}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json() as {
      status: string;
      model: string;
      device: string;
      embedding_dim: number;
    };

    return {
      status: data.status,
      model: data.model,
      device: data.device,
      embeddingDim: data.embedding_dim,
    };
  } catch (err) {
    console.error('[CLIP] Health check failed:', err);
    return null;
  }
}

/**
 * Extract CLIP embedding for a single image
 *
 * @param imageBase64 - Base64-encoded image data
 * @returns Embedding vector
 */
export async function getEmbedding(imageBase64: string): Promise<number[] | null> {
  const config = getClipEmbeddingsConfig();

  if (!config.enabled) {
    console.log('[CLIP] Service disabled');
    return null;
  }

  try {
    const response = await fetch(`${config.baseUrl}/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(config.timeout),
      body: JSON.stringify({ image: imageBase64 }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`CLIP embedding failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as ClipEmbeddingResult;
    return data.embedding;
  } catch (err) {
    console.error('[CLIP] Embedding extraction failed:', err);
    return null;
  }
}

/**
 * Extract CLIP embeddings for multiple images in batch
 *
 * @param imagesBase64 - Array of base64-encoded image data
 * @returns Array of embedding vectors
 */
export async function getEmbeddingsBatch(
  imagesBase64: string[]
): Promise<ClipBatchEmbeddingResult | null> {
  const config = getClipEmbeddingsConfig();

  if (!config.enabled) {
    console.log('[CLIP] Service disabled');
    return null;
  }

  // Note: Callers must ensure container is running before calling this function
  // (detectBoundariesWithClip ensures container at start)

  try {
    const response = await fetch(`${config.baseUrl}/embed_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(config.timeout * 2), // Longer timeout for batch
      body: JSON.stringify({ images: imagesBase64 }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`CLIP batch embedding failed: ${response.status} - ${errorText}`);
    }

    const data = await response.json() as ClipBatchEmbeddingResult;
    return data;
  } catch (err) {
    console.error('[CLIP] Batch embedding extraction failed:', err);
    return null;
  }
}

/**
 * Calculate diversity score for a frame relative to already-selected frames.
 * Higher score = more different from existing selection (more desirable).
 *
 * @param frameEmbedding - Embedding of candidate frame
 * @param selectedEmbeddings - Embeddings of already-selected frames
 * @returns Diversity score (0-1) and nearest frame info
 */
export async function calculateDiversityScore(
  frameEmbedding: number[],
  selectedEmbeddings: number[][]
): Promise<ClipDiversityResult> {
  const config = getClipEmbeddingsConfig();

  // If service disabled or no selected frames, return max diversity
  if (!config.enabled || selectedEmbeddings.length === 0) {
    return {
      diversityScore: 1.0,
      nearestSimilarity: 0.0,
      nearestIndex: null,
    };
  }

  try {
    const response = await fetch(`${config.baseUrl}/diversity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(config.timeout),
      body: JSON.stringify({
        frame_embedding: frameEmbedding,
        selected_embeddings: selectedEmbeddings,
      }),
    });

    if (!response.ok) {
      throw new Error(`CLIP diversity calculation failed: ${response.status}`);
    }

    const data = await response.json() as {
      diversity_score: number;
      nearest_similarity: number;
      nearest_index: number | null;
    };

    return {
      diversityScore: data.diversity_score,
      nearestSimilarity: data.nearest_similarity,
      nearestIndex: data.nearest_index,
    };
  } catch (err) {
    console.error('[CLIP] Diversity calculation failed:', err);
    // Fallback: assume diverse
    return {
      diversityScore: 0.5,
      nearestSimilarity: 0.5,
      nearestIndex: null,
    };
  }
}

/**
 * Calculate cosine similarity between two embeddings locally.
 * Useful when you already have embeddings and want to avoid network call.
 *
 * @param embedding1 - First embedding vector
 * @param embedding2 - Second embedding vector
 * @returns Cosine similarity (0-1)
 */
export function cosineSimilarity(embedding1: number[], embedding2: number[]): number {
  if (embedding1.length !== embedding2.length) {
    throw new Error('Embedding dimensions must match');
  }

  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;

  for (let i = 0; i < embedding1.length; i++) {
    dotProduct += embedding1[i] * embedding2[i];
    norm1 += embedding1[i] * embedding1[i];
    norm2 += embedding2[i] * embedding2[i];
  }

  // Embeddings are pre-normalized, so norms should be ~1
  const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);
  return magnitude === 0 ? 0 : dotProduct / magnitude;
}

/**
 * Calculate diversity score locally without network call.
 * Uses pre-computed embeddings.
 *
 * @param frameEmbedding - Embedding of candidate frame
 * @param selectedEmbeddings - Embeddings of already-selected frames
 * @returns Diversity score (0-1)
 */
export function calculateDiversityLocal(
  frameEmbedding: number[],
  selectedEmbeddings: number[][]
): number {
  if (selectedEmbeddings.length === 0) {
    return 1.0;
  }

  // Find maximum similarity to any selected frame
  let maxSimilarity = 0;
  for (const selected of selectedEmbeddings) {
    const sim = cosineSimilarity(frameEmbedding, selected);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
    }
  }

  // Diversity = inverse of max similarity
  return 1.0 - maxSimilarity;
}

/**
 * Select diverse representative frames using k-means clustering.
 *
 * @param embeddings - Array of frame embeddings
 * @param numClips - Number of representative frames to select
 * @param timestamps - Optional timestamps for chronological sorting
 * @returns Indices of diverse representative frames
 */
export async function selectDiverseFrames(
  embeddings: number[][],
  numClips: number,
  timestamps?: number[]
): Promise<ClipClusterResult | null> {
  const config = getClipEmbeddingsConfig();

  if (!config.enabled) {
    console.log('[CLIP] Service disabled');
    return null;
  }

  try {
    const response = await fetch(`${config.baseUrl}/cluster`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(config.timeout),
      body: JSON.stringify({
        embeddings,
        num_clusters: numClips,
        timestamps: timestamps || embeddings.map((_, i) => i),
      }),
    });

    if (!response.ok) {
      throw new Error(`CLIP clustering failed: ${response.status}`);
    }

    const data = await response.json() as {
      representatives: number[];
      clusters: number[];
      num_clusters: number;
    };

    console.log(`[CLIP] Selected ${data.representatives.length} diverse frames via clustering`);

    return {
      representatives: data.representatives,
      clusters: data.clusters,
      numClusters: data.num_clusters,
    };
  } catch (err) {
    console.error('[CLIP] Clustering failed:', err);
    return null;
  }
}

/**
 * Greedy diverse frame selection (local, no network call).
 * Iteratively selects frame most different from already-selected frames.
 *
 * @param embeddings - Array of frame embeddings
 * @param numClips - Number of frames to select
 * @param timestamps - Timestamps for each embedding
 * @returns Indices of selected frames (sorted by timestamp)
 */
export function selectDiverseFramesGreedy(
  embeddings: number[][],
  numClips: number,
  timestamps?: number[]
): number[] {
  if (embeddings.length <= numClips) {
    return embeddings.map((_, i) => i);
  }

  const selected: number[] = [];
  const selectedEmbeddings: number[][] = [];

  // Start with first frame
  selected.push(0);
  selectedEmbeddings.push(embeddings[0]);

  // Greedily add most diverse frames
  while (selected.length < numClips) {
    let maxDiversity = -1;
    let maxIndex = -1;

    for (let i = 0; i < embeddings.length; i++) {
      if (selected.includes(i)) continue;

      const diversity = calculateDiversityLocal(embeddings[i], selectedEmbeddings);
      if (diversity > maxDiversity) {
        maxDiversity = diversity;
        maxIndex = i;
      }
    }

    if (maxIndex >= 0) {
      selected.push(maxIndex);
      selectedEmbeddings.push(embeddings[maxIndex]);
    } else {
      break;
    }
  }

  // Sort by timestamp to maintain chronological order
  if (timestamps) {
    selected.sort((a, b) => timestamps[a] - timestamps[b]);
  } else {
    selected.sort((a, b) => a - b);
  }

  return selected;
}

// ============================================
// Scene Boundary Detection via CLIP Embeddings
// ============================================

export interface ClipBoundaryConfig {
  /** Frame extraction interval in seconds (default: 0.5) */
  frameInterval: number;
  /** Similarity threshold below which a boundary is detected (default: 0.7) */
  similarityThreshold: number;
  /** Minimum gap between boundaries in seconds (default: 2.0) */
  minBoundaryGap: number;
}

export interface ClipBoundaryResult {
  cuts: number[];
  frameCount: number;
  embeddingsExtracted: number;
  boundariesDetected: number;
  processingTimeMs: number;
}

/**
 * Detect scene boundaries using CLIP visual embeddings.
 *
 * This method extracts frames at regular intervals, computes CLIP embeddings,
 * and detects boundaries where cosine similarity between consecutive frames
 * drops below a threshold.
 *
 * @param videoPath - Path to video file
 * @param config - Boundary detection configuration
 * @param stopAfterUse - Stop CLIP container after detection to free VRAM
 * @param onProgress - Optional progress callback
 * @returns Boundary detection result with cut timestamps
 */
export async function detectBoundariesWithClip(
  videoPath: string,
  config: Partial<ClipBoundaryConfig> = {},
  stopAfterUse: boolean = true,
  onProgress?: (processed: number, total: number) => void
): Promise<ClipBoundaryResult | null> {
  const cfg: ClipBoundaryConfig = {
    frameInterval: config.frameInterval ?? 0.5,
    similarityThreshold: config.similarityThreshold ?? 0.7,
    minBoundaryGap: config.minBoundaryGap ?? 2.0,
  };

  const clipConfig = getClipEmbeddingsConfig();
  if (!clipConfig.enabled) {
    console.log('[CLIP] Service disabled, skipping boundary detection');
    return null;
  }

  const startTime = Date.now();
  console.log(`[CLIP] Starting boundary detection for ${videoPath}`);
  console.log(`[CLIP] Config: interval=${cfg.frameInterval}s, threshold=${cfg.similarityThreshold}, minGap=${cfg.minBoundaryGap}s`);

  // Ensure CLIP container is running
  const serviceReady = await ensureClipEmbeddingsRunning();
  if (!serviceReady) {
    console.warn('[CLIP] Service not available for boundary detection');
    return null;
  }

  try {
    // Step 1: Get video duration using ffprobe
    const duration = await getVideoDurationForClip(videoPath);
    if (duration <= 0) {
      console.error('[CLIP] Could not determine video duration');
      return null;
    }

    console.log(`[CLIP] Video duration: ${duration.toFixed(1)}s`);

    // Step 2: Extract frames at regular intervals
    const timestamps: number[] = [];
    for (let t = 0; t < duration; t += cfg.frameInterval) {
      timestamps.push(t);
    }

    console.log(`[CLIP] Extracting ${timestamps.length} frames...`);

    // Extract frames in batches to manage memory
    const BATCH_SIZE = CLIP_FRAME_BATCH_SIZE;
    const totalBatches = Math.ceil(timestamps.length / BATCH_SIZE);
    const allEmbeddings: (number[] | null)[] = [];

    for (let i = 0; i < timestamps.length; i += BATCH_SIZE) {
      const batchTimestamps = timestamps.slice(i, i + BATCH_SIZE);
      const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
      const frameStart = i + 1;
      const frameEnd = Math.min(i + BATCH_SIZE, timestamps.length);

      console.log(`[CLIP] Processing batch ${batchNumber}/${totalBatches} (frames ${frameStart}-${frameEnd}/${timestamps.length})...`);

      const batchFrames = await extractFramesForClip(videoPath, batchTimestamps);

      if (batchFrames.length === 0) {
        console.warn(`[CLIP] Failed to extract frames for batch ${batchNumber}/${totalBatches}`);
        // Fill with nulls for this batch
        for (let j = 0; j < batchTimestamps.length; j++) {
          allEmbeddings.push(null);
        }
        continue;
      }

      // Convert frames to base64
      const framesBase64 = batchFrames.map(f => f.toString('base64'));

      // Get embeddings for batch
      const batchResult = await getEmbeddingsBatch(framesBase64);

      if (batchResult) {
        allEmbeddings.push(...batchResult.embeddings);
        console.log(`[CLIP] Batch ${batchNumber} complete: ${frameEnd}/${timestamps.length} frames processed`);
      } else {
        // Fill with nulls if batch failed
        for (let j = 0; j < batchTimestamps.length; j++) {
          allEmbeddings.push(null);
        }
        console.warn(`[CLIP] Batch ${batchNumber} failed: ${frameEnd}/${timestamps.length} frames processed (with errors)`);
      }

      onProgress?.(frameEnd, timestamps.length);
    }

    console.log(`[CLIP] Extracted ${allEmbeddings.filter(e => e !== null).length}/${timestamps.length} embeddings`);

    // Step 3: Calculate similarity between consecutive frames
    const similarities: { timestamp: number; similarity: number }[] = [];

    for (let i = 1; i < allEmbeddings.length; i++) {
      const prev = allEmbeddings[i - 1];
      const curr = allEmbeddings[i];

      if (prev && curr) {
        const sim = cosineSimilarity(prev, curr);
        similarities.push({
          timestamp: timestamps[i],
          similarity: sim,
        });
      }
    }

    // Step 4: Detect boundaries (similarity drops below threshold)
    const rawBoundaries: number[] = [];

    for (const entry of similarities) {
      if (entry.similarity < cfg.similarityThreshold) {
        rawBoundaries.push(entry.timestamp);
      }
    }

    console.log(`[CLIP] Found ${rawBoundaries.length} raw boundaries`);

    // Step 5: Merge nearby boundaries (within minBoundaryGap)
    const cuts: number[] = [];
    let lastBoundary = -Infinity;

    for (const boundary of rawBoundaries) {
      if (boundary - lastBoundary >= cfg.minBoundaryGap) {
        cuts.push(boundary);
        lastBoundary = boundary;
      }
    }

    console.log(`[CLIP] After merging: ${cuts.length} boundaries`);

    const processingTimeMs = Date.now() - startTime;

    return {
      cuts,
      frameCount: timestamps.length,
      embeddingsExtracted: allEmbeddings.filter(e => e !== null).length,
      boundariesDetected: cuts.length,
      processingTimeMs,
    };
  } catch (err) {
    console.error('[CLIP] Boundary detection failed:', err);
    return null;
  } finally {
    if (stopAfterUse) {
      await stopClipEmbeddings();
    }
  }
}

/**
 * Get video duration using ffprobe
 */
async function getVideoDurationForClip(videoPath: string): Promise<number> {
  const { execSync } = await import('child_process');

  try {
    const output = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`,
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    );
    return parseFloat(output.trim()) || 0;
  } catch (err) {
    console.error('[CLIP] Failed to get video duration:', err);
    return 0;
  }
}

/**
 * Extract frames at specific timestamps using FFmpeg batch extraction.
 * Uses fps filter to extract all frames in a single ffmpeg call for massive speedup.
 */
async function extractFramesForClip(
  videoPath: string,
  timestamps: number[]
): Promise<Buffer[]> {
  const { execSync } = await import('child_process');

  if (timestamps.length === 0) return [];

  // Calculate frame interval from timestamps
  const interval = timestamps.length > 1
    ? timestamps[1] - timestamps[0]
    : 0.5;

  const startTime = timestamps[0];
  const duration = timestamps[timestamps.length - 1] - startTime + interval;

  try {
    // Single ffmpeg call extracts all frames using fps filter
    // Output as concatenated JPEGs to pipe
    const buffer = execSync(
      `ffmpeg -ss ${startTime} -t ${duration} -i "${videoPath}" ` +
      `-vf "fps=1/${interval}" -c:v mjpeg -f image2pipe -q:v 5 pipe:1`,
      {
        encoding: 'buffer',
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 100 * 1024 * 1024, // 100MB for batch
      }
    );

    // Split concatenated JPEGs by SOI/EOI markers
    const frames = splitJpegBuffer(buffer);
    console.log(`[CLIP] Batch extracted ${frames.length} frames (expected ${timestamps.length})`);
    return frames;
  } catch (err) {
    console.warn(`[CLIP] Batch frame extraction failed, falling back to sequential`, err);
    return extractFramesSequential(videoPath, timestamps);
  }
}

/**
 * Split a buffer containing concatenated JPEG images into individual frames.
 * JPEGs are delimited by SOI (FFD8) and EOI (FFD9) markers.
 */
function splitJpegBuffer(buffer: Buffer): Buffer[] {
  const frames: Buffer[] = [];
  const SOI = Buffer.from([0xFF, 0xD8]); // JPEG Start of Image
  const EOI = Buffer.from([0xFF, 0xD9]); // JPEG End of Image

  let start = 0;
  while (start < buffer.length) {
    const soiIndex = buffer.indexOf(SOI, start);
    if (soiIndex === -1) break;

    const eoiIndex = buffer.indexOf(EOI, soiIndex + 2);
    if (eoiIndex === -1) break;

    frames.push(buffer.subarray(soiIndex, eoiIndex + 2));
    start = eoiIndex + 2;
  }

  return frames;
}

/**
 * Fallback: Extract frames sequentially (one ffmpeg call per frame).
 * Used when batch extraction fails.
 */
async function extractFramesSequential(
  videoPath: string,
  timestamps: number[]
): Promise<Buffer[]> {
  const { execSync } = await import('child_process');
  const frames: Buffer[] = [];

  for (const timestamp of timestamps) {
    try {
      const buffer = execSync(
        `ffmpeg -ss ${timestamp} -i "${videoPath}" -vframes 1 -f image2 -c:v mjpeg -q:v 5 pipe:1`,
        {
          encoding: 'buffer',
          stdio: ['pipe', 'pipe', 'pipe'],
          maxBuffer: 10 * 1024 * 1024,
        }
      );
      frames.push(buffer);
    } catch (err) {
      console.warn(`[CLIP] Failed to extract frame at ${timestamp}s`);
    }
  }

  return frames;
}
