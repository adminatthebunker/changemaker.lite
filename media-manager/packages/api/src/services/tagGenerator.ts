/**
 * Tag Generator Service
 *
 * Generates tag suggestions for content using AI vision analysis.
 * Can reuse existing digest tags if available, or run lightweight analysis.
 */

import { db, schema } from '../db/index.js';
import { eq, sql, and, inArray, isNull, count, notInArray } from 'drizzle-orm';
import {
  extractFrames,
  cleanupTempDir,
  getVideoDuration,
} from './digest/frameExtractor.js';
import { readFile } from 'fs/promises';
import { exec } from 'child_process';
import { promisify } from 'util';
import { join, basename } from 'path';
import { existsSync } from 'fs';
import type {
  TagGenerationContentType,
  TagGenerationOptions,
  TagSuggestion,
  ContentTagResult,
  TagGenerationJob,
} from '../db/schema.js';

const execAsync = promisify(exec);

import { getDigestVisionModel, getDigestTextModel } from './modelSettings.js';
import { getJoyTagBackend, type JoyTagBatchImage } from './digest/joytagBackend.js';
import { mapJoyTagsToTaxonomy } from './digest/joytagMappings.js';

const OLLAMA_BASE_URL = process.env.DIGEST_OLLAMA_URL || process.env.OLLAMA_BASE_URL || 'http://ollama:11434';
const DEFAULT_FRAME_COUNT = 5;
const DEFAULT_FRAME_INTERVAL = 30;

/**
 * Progress callback for streaming updates
 */
export interface TagGenerationCallbacks {
  onLog?: (message: string) => void;
  onProgress?: (current: number, total: number) => void;
  onContentStart?: (contentId: number, filename: string) => void;
  onContentComplete?: (result: ContentTagResult) => void;
}

/**
 * Load all existing tags from database for matching
 */
async function loadExistingTags(): Promise<Array<{ id: number; categoryId: number; categoryName: string; name: string }>> {
  const categories = await db.query.tagCategories.findMany();
  const tags = await db.query.tags.findMany();

  const categoryMap = new Map(categories.map(c => [c.id, c.name]));

  return tags.map(t => ({
    id: t.id,
    categoryId: t.categoryId,
    categoryName: categoryMap.get(t.categoryId) || 'Unknown',
    name: t.name,
  }));
}

/**
 * Normalize a tag value for comparison
 * Exported for reuse in position normalization
 */
export function normalizeTagValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calculate fuzzy match score between two strings (0-1)
 * Exported for reuse in position normalization
 */
export function fuzzyMatchScore(a: string, b: string): number {
  const normA = normalizeTagValue(a);
  const normB = normalizeTagValue(b);

  if (normA === normB) return 1.0;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;

  // Levenshtein-based similarity
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1.0;

  const distance = levenshteinDistance(normA, normB);
  return 1 - distance / maxLen;
}

function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Match generated tags against existing database tags
 */
function matchTagsToExisting(
  generatedTags: Array<{ category: string; value: string; confidence: number }>,
  existingTags: Array<{ id: number; categoryName: string; name: string }>,
  frameIndices: number[]
): TagSuggestion[] {
  const suggestions: TagSuggestion[] = [];
  const MATCH_THRESHOLD = 0.6;

  for (const genTag of generatedTags) {
    let bestMatch: { id: number; score: number; categoryName: string; name: string } | null = null;

    // Try to find matching tag
    for (const existing of existingTags) {
      // Check if category matches
      const categoryScore = fuzzyMatchScore(genTag.category, existing.categoryName);
      if (categoryScore < 0.5) continue;

      // Check tag name match
      const nameScore = fuzzyMatchScore(genTag.value, existing.name);
      const combinedScore = (categoryScore * 0.3 + nameScore * 0.7);

      if (combinedScore >= MATCH_THRESHOLD && (!bestMatch || combinedScore > bestMatch.score)) {
        bestMatch = {
          id: existing.id,
          score: combinedScore,
          categoryName: existing.categoryName,
          name: existing.name,
        };
      }
    }

    suggestions.push({
      tagId: bestMatch?.id,
      categoryName: bestMatch?.categoryName || genTag.category,
      tagName: bestMatch?.name || genTag.value,
      confidence: Math.round(genTag.confidence * (bestMatch?.score || 0.8) * 100),
      frameIndices,
      isMatched: !!bestMatch,
    });
  }

  // Deduplicate by tag name
  const seen = new Set<string>();
  return suggestions.filter(s => {
    const key = `${s.categoryName}:${s.tagName}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Call Ollama text model for tagging
 */
async function callTextModel(prompt: string): Promise<string> {
  const model = await getDigestTextModel();
  const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      think: false,
      options: {
        temperature: 0.3,
        num_predict: 1024,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama request failed: ${response.status}`);
  }

  const data = await response.json();
  return data.response || '';
}

/**
 * Call Ollama vision model for description
 */
async function callVisionModel(prompt: string, imageBase64: string): Promise<string> {
  const model = await getDigestVisionModel();
  const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      images: [imageBase64],
      stream: false,
      think: false,
      options: {
        temperature: 0.3,
        num_predict: 1024,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama vision request failed: ${response.status}`);
  }

  const data = await response.json();
  return data.response || '';
}

/**
 * Analyze a single frame for tags
 */
async function analyzeFrameForTags(
  framePath: string,
  existingTags: Array<{ id: number; categoryName: string; name: string }>,
  frameIndex: number
): Promise<TagSuggestion[]> {
  // Read and encode frame
  const imageBuffer = await readFile(framePath);
  const imageBase64 = imageBuffer.toString('base64');

  // Stage 1: Get description from vision model
  const descriptionPrompt = `Describe this adult video frame in detail. Include:
- What is happening (actions, positions)
- Number of performers and their characteristics
- Setting/location
- Notable visual elements

Be direct and clinical. Describe what you see.`;

  const description = await callVisionModel(descriptionPrompt, imageBase64);

  // Format existing tags for context
  const tagsByCategory = new Map<string, string[]>();
  for (const tag of existingTags) {
    if (!tagsByCategory.has(tag.categoryName)) {
      tagsByCategory.set(tag.categoryName, []);
    }
    tagsByCategory.get(tag.categoryName)!.push(tag.name);
  }

  const existingTagsStr = Array.from(tagsByCategory.entries())
    .map(([cat, tags]) => `${cat}: ${tags.join(', ')}`)
    .join('\n');

  // Stage 2: Extract tags from description
  const taggingPrompt = `SYSTEM: You are extracting searchable tags from adult content. Extract accurate tags that match an existing taxonomy when possible.

DESCRIPTION FROM PREVIOUS ANALYSIS:
${description}

EXISTING TAGS IN DATABASE (prefer these when applicable):
${existingTagsStr}

TASK: Extract tags from the description. For each tag:
1. Check if it matches an existing tag from the database list
2. If matched, use the EXACT spelling from the database
3. Assign confidence 0.0-1.0 based on how certain you are

Return ONLY this JSON:
{
  "extractedTags": [
    {"category": "position", "value": "string", "confidence": 0.0-1.0},
    {"category": "act", "value": "string", "confidence": 0.0-1.0},
    {"category": "setting", "value": "string", "confidence": 0.0-1.0}
  ]
}

Begin response with { and end with }`;

  const taggingResponse = await callTextModel(taggingPrompt);

  // Parse JSON response
  try {
    const jsonMatch = taggingResponse.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn('[TagGenerator] No JSON found in tagging response');
      return [];
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const extractedTags = parsed.extractedTags || [];

    return matchTagsToExisting(extractedTags, existingTags, [frameIndex]);
  } catch (err) {
    console.error('[TagGenerator] Failed to parse tagging response:', err);
    return [];
  }
}

/**
 * Analyze frames using JoyTag batch processing
 * Returns tag suggestions mapped to database tags
 * JoyTag is now required - throws an error if unavailable (no Ollama fallback)
 */
async function analyzeFramesWithJoyTag(
  framePaths: string[],
  existingTags: Array<{ id: number; categoryName: string; name: string }>,
  callbacks?: TagGenerationCallbacks
): Promise<TagSuggestion[]> {
  const joytagBackend = await getJoyTagBackend();

  // Check if JoyTag is enabled - now required
  if (!joytagBackend.isEnabled()) {
    throw new Error('JoyTag is disabled in configuration. Tag generation requires JoyTag.');
  }

  // Check service availability - now required
  const health = await joytagBackend.healthCheck();
  if (health.status !== 'ok' || !health.modelLoaded) {
    throw new Error(`JoyTag service not ready (status: ${health.status}, model loaded: ${health.modelLoaded}). Ensure the JoyTag container is running and healthy.`);
  }

  callbacks?.onLog?.(`Using JoyTag for tag generation (${framePaths.length} frames, GPU: ${health.gpuAvailable})...`);

  // Prepare batch images
  const batchImages: JoyTagBatchImage[] = [];
  for (let i = 0; i < framePaths.length; i++) {
    const imageBuffer = await readFile(framePaths[i]);
    batchImages.push({
      index: i,
      imageBase64: imageBuffer.toString('base64'),
      timestamp: i,
    });
  }

  // Run batch analysis
  const startTime = Date.now();
  const batchResult = await joytagBackend.analyzeBatch(batchImages);
  const elapsedMs = Date.now() - startTime;
  callbacks?.onLog?.(`JoyTag batch complete: ${batchResult.imagesProcessed} images in ${elapsedMs}ms`);

  // Aggregate tags across all frames
  const tagCounts = new Map<string, {
    category: string;
    value: string;
    totalConfidence: number;
    count: number;
    frameIndices: number[];
  }>();

  for (const result of batchResult.results) {
    // Map JoyTag's Danbooru tags to taxonomy
    const mappedTags = mapJoyTagsToTaxonomy(result.tags);

    for (const mt of mappedTags) {
      const key = `${mt.category}:${mt.value}`.toLowerCase();
      const existing = tagCounts.get(key);
      if (existing) {
        existing.totalConfidence += mt.confidence;
        existing.count++;
        existing.frameIndices.push(result.index);
      } else {
        tagCounts.set(key, {
          category: mt.category,
          value: mt.value,
          totalConfidence: mt.confidence,
          count: 1,
          frameIndices: [result.index],
        });
      }
    }
  }

  // Convert to suggestions and match against existing database tags
  const suggestions: TagSuggestion[] = [];
  const minFrameCount = Math.max(1, Math.ceil(framePaths.length * 0.1)); // Require tag in 10% of frames

  for (const [, data] of tagCounts) {
    // Skip tags that don't appear in enough frames
    if (data.count < minFrameCount) continue;

    const avgConfidence = data.totalConfidence / data.count;

    // Find best matching existing database tag
    let bestMatch: { id: number; categoryName: string; name: string; score: number } | null = null;

    for (const existing of existingTags) {
      const categoryScore = fuzzyMatchScore(data.category, existing.categoryName);
      if (categoryScore < 0.5) continue;

      const nameScore = fuzzyMatchScore(data.value, existing.name);
      const combinedScore = categoryScore * 0.3 + nameScore * 0.7;

      if (combinedScore >= 0.6 && (!bestMatch || combinedScore > bestMatch.score)) {
        bestMatch = { ...existing, score: combinedScore };
      }
    }

    suggestions.push({
      tagId: bestMatch?.id,
      categoryName: bestMatch?.categoryName || data.category,
      tagName: bestMatch?.name || data.value,
      confidence: Math.round(avgConfidence * (bestMatch?.score || 0.8) * 100),
      frameIndices: [...new Set(data.frameIndices)],
      isMatched: !!bestMatch,
    });
  }

  callbacks?.onLog?.(`JoyTag analysis complete: ${suggestions.length} tags suggested`);
  return suggestions.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Get existing tags for a public media item
 */
async function getExistingPublicMediaTags(mediaId: number): Promise<number[]> {
  const existing = await db.query.publicMediaTags.findMany({
    where: eq(schema.publicMediaTags.mediaId, mediaId),
  });
  return existing.map(t => t.tagId);
}

/**
 * Get existing tags from a video digest
 */
async function getDigestTags(
  videoId: number,
  existingTags: Array<{ id: number; categoryName: string; name: string }>
): Promise<{ digestId: number; suggestions: TagSuggestion[] } | null> {
  // Find the most recent completed digest for this video
  const digest = await db.query.videoDigests.findFirst({
    where: and(
      eq(schema.videoDigests.videoId, videoId),
      eq(schema.videoDigests.status, 'completed')
    ),
    orderBy: (digests, { desc }) => [desc(digests.completedAt)],
  });

  if (!digest || !digest.tags) {
    return null;
  }

  // Convert digest tags to TagSuggestion format
  const suggestions: TagSuggestion[] = [];
  const digestTags = digest.tags as Array<{ category: string; value: string; confidence: number; frames?: number[] }>;

  for (const tag of digestTags) {
    // Find matching existing tag
    const match = existingTags.find(
      t =>
        fuzzyMatchScore(t.categoryName, tag.category) > 0.6 &&
        fuzzyMatchScore(t.name, tag.value) > 0.6
    );

    suggestions.push({
      tagId: match?.id,
      categoryName: match?.categoryName || tag.category,
      tagName: match?.name || tag.value,
      confidence: Math.round(tag.confidence * 100),
      frameIndices: tag.frames || [],
      isMatched: !!match,
    });
  }

  return { digestId: digest.id, suggestions };
}

/**
 * Process a single content item for tag generation
 */
export async function generateTagsForContent(
  contentId: number,
  contentType: TagGenerationContentType,
  options: TagGenerationOptions,
  existingTags: Array<{ id: number; categoryName: string; name: string }>,
  callbacks?: TagGenerationCallbacks
): Promise<ContentTagResult> {
  let videoPath: string;
  let filename: string;
  let thumbnailPath: string | undefined;
  let existingTagIds: number[] = [];

  // Get content info based on type
  if (contentType === 'public') {
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, contentId),
    });
    if (!media) throw new Error(`Public media ${contentId} not found`);

    videoPath = media.path;
    filename = media.filename;
    thumbnailPath = media.thumbnailPath || undefined;
    existingTagIds = await getExistingPublicMediaTags(contentId);

    // Check for existing digest tags if reuse is enabled
    if (options.reuseDigestTags !== false && media.videoId) {
      callbacks?.onLog?.(`Checking for existing digest tags for video ${media.videoId}...`);
      const digestResult = await getDigestTags(media.videoId, existingTags);
      if (digestResult) {
        callbacks?.onLog?.(`Found ${digestResult.suggestions.length} tags from digest ${digestResult.digestId}`);
        return {
          contentId,
          contentType,
          filename,
          thumbnailPath,
          existingTags: existingTagIds,
          suggestedTags: digestResult.suggestions,
          digestId: digestResult.digestId,
          processedAt: new Date().toISOString(),
        };
      }
    }
  } else if (contentType === 'inbox') {
    // Inbox files are stored differently - need to look them up
    // For now, assume contentId is passed as a path hash or similar
    throw new Error('Inbox content type not yet implemented');
  } else if (contentType === 'upload') {
    const upload = await db.query.userUploads.findFirst({
      where: eq(schema.userUploads.id, contentId),
    });
    if (!upload) throw new Error(`Upload ${contentId} not found`);

    // Construct path to upload file
    const uploadsDir = process.env.UPLOADS_DIR || '/app/data/uploads';
    videoPath = join(uploadsDir, upload.filename);
    filename = upload.originalFilename || upload.filename;
    thumbnailPath = upload.thumbnailPath || undefined;
  } else {
    throw new Error(`Unknown content type: ${contentType}`);
  }

  // Verify file exists
  if (!existsSync(videoPath)) {
    throw new Error(`Video file not found: ${videoPath}`);
  }

  callbacks?.onLog?.(`Processing ${filename}...`);
  callbacks?.onContentStart?.(contentId, filename);

  // Extract frames
  const frameCount = options.frameCount || DEFAULT_FRAME_COUNT;
  const duration = await getVideoDuration(videoPath);
  const interval = Math.max(10, Math.floor(duration / (frameCount + 1)));

  callbacks?.onLog?.(`Extracting ${frameCount} frames (every ${interval}s from ${Math.round(duration)}s video)...`);

  const { framePaths, frameDir } = await extractFrames(videoPath, interval);
  const framesToAnalyze = framePaths.slice(0, frameCount);

  callbacks?.onLog?.(`Extracted ${framesToAnalyze.length} frames, starting AI analysis...`);

  try {
    // Use JoyTag for tag generation (required - no fallback)
    const suggestions = await analyzeFramesWithJoyTag(
      framesToAnalyze,
      existingTags,
      callbacks
    );

    const result: ContentTagResult = {
      contentId,
      contentType,
      filename,
      thumbnailPath,
      existingTags: existingTagIds,
      suggestedTags: suggestions,
      framePaths: framesToAnalyze,
      processedAt: new Date().toISOString(),
    };

    callbacks?.onContentComplete?.(result);
    return result;
  } finally {
    // Cleanup temp frames
    await cleanupTempDir(frameDir);
  }
}

/**
 * Aggregate tag suggestions across multiple frames
 */
function aggregateSuggestions(suggestions: TagSuggestion[]): TagSuggestion[] {
  const tagMap = new Map<string, TagSuggestion>();

  for (const suggestion of suggestions) {
    const key = `${suggestion.categoryName}:${suggestion.tagName}`;
    const existing = tagMap.get(key);

    if (existing) {
      // Merge: take higher confidence, combine frame indices
      existing.confidence = Math.max(existing.confidence, suggestion.confidence);
      existing.frameIndices = [...new Set([...existing.frameIndices, ...suggestion.frameIndices])];
    } else {
      tagMap.set(key, { ...suggestion });
    }
  }

  // Sort by confidence descending
  return Array.from(tagMap.values()).sort((a, b) => b.confidence - a.confidence);
}

/**
 * Get content items for tag generation with filtering
 */
export async function getContentForTagGeneration(
  contentType: TagGenerationContentType,
  filter: 'all' | 'tagged' | 'untagged',
  limit: number = 50,
  offset: number = 0
): Promise<{ items: Array<{ id: number; filename: string; thumbnailPath?: string; tagCount: number }>; total: number; taggedCount: number; untaggedCount: number }> {
  if (contentType === 'public') {
    // Get all public media with tag counts
    const allMedia = await db
      .select({
        id: schema.publicMedia.id,
        filename: schema.publicMedia.filename,
        thumbnailPath: schema.publicMedia.thumbnailPath,
      })
      .from(schema.publicMedia)
      .orderBy(schema.publicMedia.id);

    // Get tag counts for each media
    const tagCounts = await db
      .select({
        mediaId: schema.publicMediaTags.mediaId,
        count: count(),
      })
      .from(schema.publicMediaTags)
      .groupBy(schema.publicMediaTags.mediaId);

    const tagCountMap = new Map(tagCounts.map(t => [t.mediaId, Number(t.count)]));

    // Enrich media with tag counts
    const enrichedMedia = allMedia.map(m => ({
      ...m,
      thumbnailPath: m.thumbnailPath || undefined,
      tagCount: tagCountMap.get(m.id) || 0,
    }));

    // Apply filter
    let filtered = enrichedMedia;
    if (filter === 'tagged') {
      filtered = enrichedMedia.filter(m => m.tagCount > 0);
    } else if (filter === 'untagged') {
      filtered = enrichedMedia.filter(m => m.tagCount === 0);
    }

    const taggedCount = enrichedMedia.filter(m => m.tagCount > 0).length;
    const untaggedCount = enrichedMedia.filter(m => m.tagCount === 0).length;

    // Apply pagination
    const paginated = filtered.slice(offset, offset + limit);

    return {
      items: paginated,
      total: filtered.length,
      taggedCount,
      untaggedCount,
    };
  }

  if (contentType === 'upload') {
    // Get pending uploads
    const uploads = await db.query.userUploads.findMany({
      where: eq(schema.userUploads.status, 'pending'),
      orderBy: (uploads, { desc }) => [desc(uploads.createdAt)],
      limit,
      offset,
    });

    // Get suggested tag counts
    const uploadIds = uploads.map(u => u.id);
    const suggestedCounts = uploadIds.length > 0
      ? await db
          .select({
            uploadId: schema.userUploadSuggestedTags.uploadId,
            count: count(),
          })
          .from(schema.userUploadSuggestedTags)
          .where(inArray(schema.userUploadSuggestedTags.uploadId, uploadIds))
          .groupBy(schema.userUploadSuggestedTags.uploadId)
      : [];

    const suggestedCountMap = new Map(suggestedCounts.map(t => [t.uploadId, Number(t.count)]));

    const items = uploads.map(u => ({
      id: u.id,
      filename: u.originalFilename || u.filename,
      thumbnailPath: u.thumbnailPath || undefined,
      tagCount: suggestedCountMap.get(u.id) || 0,
    }));

    // Count totals
    const [{ totalCount }] = await db
      .select({ totalCount: count() })
      .from(schema.userUploads)
      .where(eq(schema.userUploads.status, 'pending'));

    return {
      items,
      total: Number(totalCount),
      taggedCount: items.filter(i => i.tagCount > 0).length,
      untaggedCount: items.filter(i => i.tagCount === 0).length,
    };
  }

  // inbox type - not yet implemented
  return { items: [], total: 0, taggedCount: 0, untaggedCount: 0 };
}

/**
 * Apply approved tags to content
 */
export async function applyTagsToContent(
  contentId: number,
  contentType: TagGenerationContentType,
  tagIds: number[]
): Promise<{ applied: number }> {
  if (contentType === 'public') {
    // Insert tags for public media
    let applied = 0;
    for (const tagId of tagIds) {
      try {
        await db.insert(schema.publicMediaTags).values({
          mediaId: contentId,
          tagId,
          addedAt: new Date(),
        }).onConflictDoNothing();
        applied++;
      } catch (err) {
        console.warn(`[TagGenerator] Failed to apply tag ${tagId} to media ${contentId}:`, err);
      }
    }
    return { applied };
  }

  if (contentType === 'upload') {
    // Insert suggested tags for uploads
    let applied = 0;
    for (const tagId of tagIds) {
      try {
        await db.insert(schema.userUploadSuggestedTags).values({
          uploadId: contentId,
          tagId,
          suggestedAt: new Date(),
        }).onConflictDoNothing();
        applied++;
      } catch (err) {
        console.warn(`[TagGenerator] Failed to apply tag ${tagId} to upload ${contentId}:`, err);
      }
    }
    return { applied };
  }

  return { applied: 0 };
}

/**
 * Run tag generation job for multiple content items
 */
export async function runTagGenerationJob(
  jobId: number,
  callbacks?: TagGenerationCallbacks
): Promise<void> {
  // Get job details
  const job = await db.query.tagGenerationJobs.findFirst({
    where: eq(schema.tagGenerationJobs.id, jobId),
  });

  if (!job) {
    throw new Error(`Tag generation job ${jobId} not found`);
  }

  const contentIds = job.contentIds;
  const options = job.options || {};
  const results: ContentTagResult[] = [];

  // Update job status
  await db.update(schema.tagGenerationJobs)
    .set({ status: 'extracting', totalItems: contentIds.length })
    .where(eq(schema.tagGenerationJobs.id, jobId));

  callbacks?.onLog?.(`Starting tag generation for ${contentIds.length} items...`);

  // Load existing tags once
  const existingTags = await loadExistingTags();
  callbacks?.onLog?.(`Loaded ${existingTags.length} existing tags from database`);

  // Update to analyzing status
  await db.update(schema.tagGenerationJobs)
    .set({ status: 'analyzing' })
    .where(eq(schema.tagGenerationJobs.id, jobId));

  // Process each content item
  for (let i = 0; i < contentIds.length; i++) {
    const contentId = contentIds[i];

    // Update current item
    await db.update(schema.tagGenerationJobs)
      .set({
        currentItem: i,
        progress: Math.round((i / contentIds.length) * 100),
      })
      .where(eq(schema.tagGenerationJobs.id, jobId));

    try {
      const result = await generateTagsForContent(
        contentId,
        job.contentType,
        options,
        existingTags,
        callbacks
      );
      results.push(result);
    } catch (err) {
      callbacks?.onLog?.(`Error processing content ${contentId}: ${err instanceof Error ? err.message : String(err)}`);
      results.push({
        contentId,
        contentType: job.contentType,
        filename: `Error: ${contentId}`,
        existingTags: [],
        suggestedTags: [],
        processedAt: new Date().toISOString(),
      });
    }
  }

  // Update job with results
  await db.update(schema.tagGenerationJobs)
    .set({
      status: 'completed',
      results,
      progress: 100,
      currentItem: contentIds.length,
      completedAt: new Date(),
    })
    .where(eq(schema.tagGenerationJobs.id, jobId));

  callbacks?.onLog?.(`Tag generation complete: ${results.length} items processed`);
}

/**
 * Run tag generation for the new main job system
 * Takes params directly instead of reading from tagGenerationJobs table
 * Used by jobs.ts tag_generation case handler
 */
export async function runTagGenerationForJob(
  contentType: TagGenerationContentType,
  contentIds: number[],
  options: TagGenerationOptions,
  callbacks?: TagGenerationCallbacks
): Promise<ContentTagResult[]> {
  const results: ContentTagResult[] = [];

  callbacks?.onLog?.(`Starting tag generation for ${contentIds.length} items...`);

  // Load existing tags once
  const existingTags = await loadExistingTags();
  callbacks?.onLog?.(`Loaded ${existingTags.length} existing tags from database`);

  // Process each content item
  for (let i = 0; i < contentIds.length; i++) {
    const contentId = contentIds[i];

    callbacks?.onProgress?.(i, contentIds.length);

    try {
      const result = await generateTagsForContent(
        contentId,
        contentType,
        options,
        existingTags,
        callbacks
      );
      results.push(result);
    } catch (err) {
      callbacks?.onLog?.(`Error processing content ${contentId}: ${err instanceof Error ? err.message : String(err)}`);
      results.push({
        contentId,
        contentType,
        filename: `Error: ${contentId}`,
        existingTags: [],
        suggestedTags: [],
        processedAt: new Date().toISOString(),
      });
    }
  }

  callbacks?.onLog?.(`Tag generation complete: ${results.length} items processed`);
  return results;
}
