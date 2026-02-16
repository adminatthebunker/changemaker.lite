/**
 * Organize & Publish Service
 *
 * Extracted from the SSE endpoint in admin.ts to be reusable by both
 * the manual SSE flow and the auto_organize_publish job handler.
 */

import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { existsSync, readdirSync } from 'fs';
import { unlink, copyFile, rename, mkdir, rm } from 'fs/promises';
import { join } from 'path';
import { getVideoMetadata, generateThumbnail, getVideoDurationOnly } from './ffprobe.js';
import { autoTagPublicMediaWithPerformers } from '../routes/faces.js';
import { getClipFormalTags, matchTagsToFormalTaxonomy } from './clipTagMapper.js';
import { executeJob } from '../routes/jobs.js';

const VIDEOS_PATH = process.env.VIDEOS_PATH || '/media/videos';
const CURATED_PATH = process.env.PUBLIC_DIR || '/media/public/curated';
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const INBOX_PATH = process.env.INBOX_PATH || '/media/local/inbox';
const THUMBNAILS_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'thumbnails')
  : '/app/data/thumbnails';

const CATEGORY_PATHS: Record<string, string> = {
  videos: VIDEOS_PATH,
  curated: CURATED_PATH,
  quickies: QUICKIES_PATH,
};

const SHORT_VIDEO_THRESHOLD = 15; // seconds

function getQualityFromResolution(width: number, height: number): string {
  const maxDim = Math.max(width, height);
  if (maxDim >= 2160) return '4K';
  if (maxDim >= 1440) return '1440p';
  if (maxDim >= 1080) return '1080p';
  if (maxDim >= 720) return '720p';
  if (maxDim >= 480) return '480p';
  return 'SD';
}

export interface OrganizePublishOptions {
  runOrganize?: boolean;
  publishClips?: boolean;
  publishScenes?: boolean;
  publishVideos?: boolean;
  runScansAfter?: boolean;
  destructive?: boolean;
  includePreviouslyPublished?: boolean;
  excludeShortVideos?: boolean;
  deleteShortVideos?: boolean;
}

export interface OrganizePublishResults {
  organize: { success: boolean; error: string | null };
  clips: { curated: number; quickies: number; videos: number; failed: number; skipped: number };
  scenes: { quickies: number; videos: number; failed: number; skipped: number };
  videos: { published: number; failed: number; skipped: number };
  scans: { library: boolean; public: boolean };
  shortVideos: { skipped: number; deleted: number };
}

export type Reporter = (event: { type: string; [key: string]: unknown }) => void;

export async function performOrganizePublish(
  options: OrganizePublishOptions,
  tagIds: number[],
  report: Reporter,
): Promise<OrganizePublishResults> {
  const runOrganize = options.runOrganize !== false;
  const publishClips = options.publishClips !== false;
  const publishScenes = options.publishScenes !== false;
  const publishVideos = options.publishVideos !== false;
  const runScansAfter = options.runScansAfter !== false;
  const destructive = options.destructive === true;
  const includePreviouslyPublished = options.includePreviouslyPublished === true;
  const excludeShortVideos = options.excludeShortVideos !== false;
  const deleteShortVideos = options.deleteShortVideos === true;

  const results: OrganizePublishResults = {
    organize: { success: false, error: null },
    clips: { curated: 0, quickies: 0, videos: 0, failed: 0, skipped: 0 },
    scenes: { quickies: 0, videos: 0, failed: 0, skipped: 0 },
    videos: { published: 0, failed: 0, skipped: 0 },
    scans: { library: false, public: false },
    shortVideos: { skipped: 0, deleted: 0 },
  };

  // Load previously published paths for skip logic
  const publishedPaths = new Set<string>();
  if (!includePreviouslyPublished) {
    const published = await db
      .select({ sourceInboxPath: schema.publishedInboxFiles.sourceInboxPath })
      .from(schema.publishedInboxFiles);
    for (const p of published) {
      publishedPaths.add(p.sourceInboxPath);
    }
  }

  const phases: string[] = [];
  if (runOrganize) phases.push('organize');
  if (publishClips) phases.push('publish_clips');
  if (publishScenes) phases.push('publish_scenes');
  if (publishVideos) phases.push('publish_videos');
  if (runScansAfter) phases.push('scans');

  report({ type: 'start', phases });

  // Phase 1: Organize
  if (runOrganize) {
    report({ type: 'phase_start', phase: 'organize', message: 'Running organize script...' });

    try {
      const [organizeJob] = await db.insert(schema.jobs).values({
        type: 'organize_studio',
        status: 'pending',
        params: {},
        createdAt: new Date(),
      }).returning();

      await new Promise<void>((resolve, reject) => {
        const checkInterval = setInterval(async () => {
          const job = await db.query.jobs.findFirst({
            where: eq(schema.jobs.id, organizeJob.id),
          });

          if (job?.status === 'completed') {
            clearInterval(checkInterval);
            resolve();
          } else if (job?.status === 'failed') {
            clearInterval(checkInterval);
            reject(new Error(job.error || 'Organize job failed'));
          }
        }, 1000);

        setImmediate(() => executeJob(organizeJob.id));

        setTimeout(() => {
          clearInterval(checkInterval);
          reject(new Error('Organize job timed out'));
        }, 300000);
      });

      results.organize.success = true;
      report({ type: 'phase_complete', phase: 'organize', success: true });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      results.organize.error = errorMsg;
      report({ type: 'phase_complete', phase: 'organize', success: false, error: errorMsg });
    }
  }

  // Phase 2: Publish Clips
  if (publishClips) {
    report({ type: 'phase_start', phase: 'publish_clips', message: 'Publishing clip files...' });

    interface ClipFileToPublish {
      filename: string;
      path: string;
      duration: number;
      folderPath: string;
    }
    const clipFilesToPublish: ClipFileToPublish[] = [];

    if (existsSync(INBOX_PATH)) {
      try {
        const entries = readdirSync(INBOX_PATH, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name.startsWith('Clips - ')) {
            const folderPath = join(INBOX_PATH, entry.name);
            const clipEntries = readdirSync(folderPath, { withFileTypes: true });
            for (const clipEntry of clipEntries) {
              if (clipEntry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(clipEntry.name)) {
                const filePath = join(folderPath, clipEntry.name);
                try {
                  const metadata = await getVideoMetadata(filePath);
                  clipFilesToPublish.push({
                    filename: clipEntry.name,
                    path: filePath,
                    duration: metadata.duration,
                    folderPath,
                  });
                } catch (err) {
                  console.error(`Error getting clip metadata: ${filePath}`, err);
                }
              }
            }
          }
        }
      } catch (err) {
        console.error('Error scanning clip folders:', err);
      }
    }

    // Warn if clip folders exist but no valid files were found (likely corrupted)
    if (clipFilesToPublish.length === 0 && existsSync(INBOX_PATH)) {
      const clipFolderCount = readdirSync(INBOX_PATH, { withFileTypes: true })
        .filter(e => e.isDirectory() && e.name.startsWith('Clips - ')).length;
      if (clipFolderCount > 0) {
        report({ type: 'phase_warning', phase: 'publish_clips', message: `Found ${clipFolderCount} clip folder(s) but 0 valid video files - clips may be corrupted` });
      }
    }

    const processedClipFolders = new Set<string>();

    let clipIndex = 0;
    for (const clip of clipFilesToPublish) {
      clipIndex++;
      const isHighlight = clip.filename.toLowerCase().includes('highlight');
      const category: 'curated' | 'quickies' | 'videos' = isHighlight
        ? 'curated'
        : clip.duration < 60
          ? 'quickies'
          : 'videos';
      const destDir = CATEGORY_PATHS[category];

      report({
        type: 'progress',
        phase: 'publish_clips',
        file: clip.filename,
        current: clipIndex,
        total: clipFilesToPublish.length,
        category,
      });

      try {
        if (publishedPaths.has(clip.path)) {
          report({ type: 'file_skipped', filename: clip.filename, reason: 'Previously published' });
          results.clips.skipped++;
          continue;
        }

        if (excludeShortVideos && clip.duration < SHORT_VIDEO_THRESHOLD) {
          if (deleteShortVideos) {
            try {
              await unlink(clip.path);
              report({ type: 'file_deleted', filename: clip.filename, reason: 'Too short (under 15s)' });
              results.shortVideos.deleted++;
              processedClipFolders.add(clip.folderPath);
            } catch (deleteErr) {
              report({ type: 'file_error', filename: clip.filename, error: `Failed to delete: ${deleteErr instanceof Error ? deleteErr.message : 'Unknown error'}` });
              results.clips.failed++;
            }
          } else {
            report({ type: 'file_skipped', filename: clip.filename, reason: 'Too short (under 15s)' });
            results.shortVideos.skipped++;
          }
          continue;
        }

        const destPath = join(destDir, clip.filename);

        if (existsSync(destPath)) {
          report({ type: 'file_skipped', filename: clip.filename, reason: 'Already exists' });
          continue;
        }

        if (!existsSync(destDir)) {
          await mkdir(destDir, { recursive: true });
        }

        if (destructive) {
          try {
            await rename(clip.path, destPath);
          } catch {
            await copyFile(clip.path, destPath);
            await unlink(clip.path);
          }
          processedClipFolders.add(clip.folderPath);
        } else {
          await copyFile(clip.path, destPath);
        }

        const metadata = await getVideoMetadata(destPath);
        const orientation = metadata.width > metadata.height ? 'H' : 'V';

        const thumbFilename = `public_${Date.now()}_${clip.filename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        await generateThumbnail(destPath, thumbPath, metadata.duration);

        const [insertedMedia] = await db.insert(schema.publicMedia).values({
          path: destPath,
          filename: clip.filename,
          category,
          durationSeconds: Math.round(metadata.duration),
          quality: getQualityFromResolution(metadata.width, metadata.height),
          orientation,
          thumbnailPath: `/admin/public-media/thumbnail/${encodeURIComponent(thumbFilename)}`,
          isLocked: false,
          createdAt: new Date(),
        }).returning();

        if (tagIds && tagIds.length > 0) {
          for (const tagId of tagIds) {
            try {
              await db.insert(schema.publicMediaTags).values({
                mediaId: insertedMedia.id,
                tagId,
                addedAt: new Date(),
              }).onConflictDoNothing();
            } catch (tagErr) {
              console.error('Failed to add tag:', tagErr);
            }
          }
        }

        try {
          await autoTagPublicMediaWithPerformers(insertedMedia.id, clip.path);
        } catch (perfErr) {
          console.warn('Auto-tagging performers failed:', perfErr);
        }

        try {
          const generatedClip = await db.query.digestGeneratedClips.findFirst({
            where: eq(schema.digestGeneratedClips.clipPath, clip.path),
          });

          if (generatedClip?.selectedClipId) {
            const clipTags = await getClipFormalTags(generatedClip.selectedClipId);

            for (const clipTag of clipTags) {
              try {
                await db.insert(schema.publicMediaTags).values({
                  mediaId: insertedMedia.id,
                  tagId: clipTag.tagId,
                  addedAt: new Date(),
                }).onConflictDoNothing();
              } catch (tagErr) {
                // Ignore duplicate tag errors
              }
            }

            if (clipTags.length > 0) {
              console.log(`[Publish] Inherited ${clipTags.length} tags from digest clip ${generatedClip.selectedClipId}`);
            }
          }
        } catch (inheritErr) {
          console.warn('Tag inheritance failed:', inheritErr);
        }

        try {
          await db.insert(schema.publishedInboxFiles).values({
            sourceInboxPath: clip.path,
            filename: clip.filename,
            publishedToPath: destPath,
            publicMediaId: insertedMedia.id,
            fileType: 'clip',
          });
        } catch (trackErr) {
          console.warn('Failed to track published clip:', trackErr);
        }

        results.clips[category]++;
        report({ type: 'file_complete', filename: clip.filename, category, success: true });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.clips.failed++;
        report({ type: 'file_error', filename: clip.filename, category, error: errorMsg });
      }
    }

    if (destructive) {
      for (const folderPath of processedClipFolders) {
        try {
          const remaining = readdirSync(folderPath);
          if (remaining.length === 0) {
            await rm(folderPath, { recursive: true });
          }
        } catch (err) {
          console.warn(`Could not clean up folder: ${folderPath}`, err);
        }
      }
    }

    report({ type: 'phase_complete', phase: 'publish_clips', stats: results.clips });
  }

  // Phase 3: Publish Scenes
  if (publishScenes) {
    report({ type: 'phase_start', phase: 'publish_scenes', message: 'Publishing scene files...' });

    interface SceneFileToPublish {
      filename: string;
      path: string;
      duration: number;
      folderPath: string;
    }
    const sceneFilesToPublish: SceneFileToPublish[] = [];

    if (existsSync(INBOX_PATH)) {
      try {
        const entries = readdirSync(INBOX_PATH, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name.startsWith('Scenes - ')) {
            const folderPath = join(INBOX_PATH, entry.name);
            const sceneEntries = readdirSync(folderPath, { withFileTypes: true });
            for (const sceneEntry of sceneEntries) {
              if (sceneEntry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(sceneEntry.name)) {
                const filePath = join(folderPath, sceneEntry.name);
                try {
                  const metadata = await getVideoMetadata(filePath);
                  sceneFilesToPublish.push({
                    filename: sceneEntry.name,
                    path: filePath,
                    duration: metadata.duration,
                    folderPath,
                  });
                } catch (err) {
                  console.error(`Error getting scene metadata: ${filePath}`, err);
                }
              }
            }
          }
        }
      } catch (err) {
        console.error('Error scanning scene folders:', err);
      }
    }

    // Warn if scene folders exist but no valid files were found (likely corrupted)
    if (sceneFilesToPublish.length === 0 && existsSync(INBOX_PATH)) {
      const sceneFolderCount = readdirSync(INBOX_PATH, { withFileTypes: true })
        .filter(e => e.isDirectory() && e.name.startsWith('Scenes - ')).length;
      if (sceneFolderCount > 0) {
        report({ type: 'phase_warning', phase: 'publish_scenes', message: `Found ${sceneFolderCount} scene folder(s) but 0 valid video files - scenes may be corrupted` });
      }
    }

    const processedSceneFolders = new Set<string>();

    let sceneIndex = 0;
    for (const scene of sceneFilesToPublish) {
      sceneIndex++;
      const category: 'quickies' | 'videos' = scene.duration < 60 ? 'quickies' : 'videos';
      const destDir = CATEGORY_PATHS[category];

      report({
        type: 'progress',
        phase: 'publish_scenes',
        file: scene.filename,
        current: sceneIndex,
        total: sceneFilesToPublish.length,
        category,
      });

      try {
        if (publishedPaths.has(scene.path)) {
          report({ type: 'file_skipped', filename: scene.filename, reason: 'Previously published' });
          results.scenes.skipped++;
          continue;
        }

        if (excludeShortVideos && scene.duration < SHORT_VIDEO_THRESHOLD) {
          if (deleteShortVideos) {
            try {
              await unlink(scene.path);
              report({ type: 'file_deleted', filename: scene.filename, reason: 'Too short (under 15s)' });
              results.shortVideos.deleted++;
              processedSceneFolders.add(scene.folderPath);
            } catch (deleteErr) {
              report({ type: 'file_error', filename: scene.filename, error: `Failed to delete: ${deleteErr instanceof Error ? deleteErr.message : 'Unknown error'}` });
              results.scenes.failed++;
            }
          } else {
            report({ type: 'file_skipped', filename: scene.filename, reason: 'Too short (under 15s)' });
            results.shortVideos.skipped++;
          }
          continue;
        }

        const destPath = join(destDir, scene.filename);

        if (existsSync(destPath)) {
          report({ type: 'file_skipped', filename: scene.filename, reason: 'Already exists' });
          continue;
        }

        if (!existsSync(destDir)) {
          await mkdir(destDir, { recursive: true });
        }

        if (destructive) {
          try {
            await rename(scene.path, destPath);
          } catch {
            await copyFile(scene.path, destPath);
            await unlink(scene.path);
          }
          processedSceneFolders.add(scene.folderPath);
        } else {
          await copyFile(scene.path, destPath);
        }

        const metadata = await getVideoMetadata(destPath);
        const orientation = metadata.width > metadata.height ? 'H' : 'V';

        const thumbFilename = `public_${Date.now()}_${scene.filename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        await generateThumbnail(destPath, thumbPath, metadata.duration);

        const [insertedMedia] = await db.insert(schema.publicMedia).values({
          path: destPath,
          filename: scene.filename,
          category,
          durationSeconds: Math.round(metadata.duration),
          quality: getQualityFromResolution(metadata.width, metadata.height),
          orientation,
          thumbnailPath: `/admin/public-media/thumbnail/${encodeURIComponent(thumbFilename)}`,
          isLocked: false,
          createdAt: new Date(),
        }).returning();

        if (tagIds && tagIds.length > 0) {
          for (const tagId of tagIds) {
            try {
              await db.insert(schema.publicMediaTags).values({
                mediaId: insertedMedia.id,
                tagId,
                addedAt: new Date(),
              }).onConflictDoNothing();
            } catch (tagErr) {
              console.error('Failed to add tag:', tagErr);
            }
          }
        }

        try {
          await autoTagPublicMediaWithPerformers(insertedMedia.id, scene.path);
        } catch (perfErr) {
          console.warn('Auto-tagging performers failed:', perfErr);
        }

        try {
          const generatedScene = await db.query.digestGeneratedScenes.findFirst({
            where: eq(schema.digestGeneratedScenes.scenePath, scene.path),
          });

          if (generatedScene?.tags && generatedScene.tags.length > 0) {
            const formalTags = await matchTagsToFormalTaxonomy(generatedScene.tags);

            for (const tag of formalTags) {
              try {
                await db.insert(schema.publicMediaTags).values({
                  mediaId: insertedMedia.id,
                  tagId: tag.tagId,
                  addedAt: new Date(),
                }).onConflictDoNothing();
              } catch (tagErr) {
                // Ignore duplicate tag errors
              }
            }

            if (formalTags.length > 0) {
              console.log(`[Publish] Inherited ${formalTags.length} tags from scene ${generatedScene.sceneNumber}`);
            }

            await db.update(schema.digestGeneratedScenes)
              .set({
                publishedToPublicMediaId: insertedMedia.id,
                publishedAt: new Date(),
              })
              .where(eq(schema.digestGeneratedScenes.id, generatedScene.id));
          }
        } catch (inheritErr) {
          console.warn('Scene tag inheritance failed:', inheritErr);
        }

        try {
          await db.insert(schema.publishedInboxFiles).values({
            sourceInboxPath: scene.path,
            filename: scene.filename,
            publishedToPath: destPath,
            publicMediaId: insertedMedia.id,
            fileType: 'scene',
          });
        } catch (trackErr) {
          console.warn('Failed to track published scene:', trackErr);
        }

        results.scenes[category]++;
        report({ type: 'file_complete', filename: scene.filename, category, success: true });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.scenes.failed++;
        report({ type: 'file_error', filename: scene.filename, category, error: errorMsg });
      }
    }

    if (destructive) {
      for (const folderPath of processedSceneFolders) {
        try {
          const remaining = readdirSync(folderPath);
          if (remaining.length === 0) {
            await rm(folderPath, { recursive: true });
          }
        } catch (err) {
          console.warn(`Could not clean up folder: ${folderPath}`, err);
        }
      }
    }

    report({ type: 'phase_complete', phase: 'publish_scenes', stats: results.scenes });
  }

  // Phase 4: Publish Videos
  if (publishVideos) {
    report({ type: 'phase_start', phase: 'publish_videos', message: 'Publishing inbox videos...' });

    const inboxVideos: Array<{ filename: string; path: string }> = [];
    if (existsSync(INBOX_PATH)) {
      const scanDir = (dir: string): void => {
        try {
          const entries = readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            const fullPath = join(dir, entry.name);

            if (entry.isDirectory()) {
              if (entry.name === 'clips' ||
                  fullPath.includes('/clips/') ||
                  entry.name.startsWith('Scenes - ') ||
                  entry.name.startsWith('Clips - ')) {
                continue;
              }
              scanDir(fullPath);
            } else if (entry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(entry.name)) {
              inboxVideos.push({
                filename: entry.name,
                path: fullPath,
              });
            }
          }
        } catch (err) {
          console.error('Error scanning inbox:', err);
        }
      };
      scanDir(INBOX_PATH);
    }

    let videoIndex = 0;
    for (const video of inboxVideos) {
      videoIndex++;

      report({
        type: 'progress',
        phase: 'publish_videos',
        file: video.filename,
        current: videoIndex,
        total: inboxVideos.length,
        category: 'videos',
      });

      try {
        if (publishedPaths.has(video.path)) {
          report({ type: 'file_skipped', filename: video.filename, reason: 'Previously published' });
          results.videos.skipped++;
          continue;
        }

        // Get duration for both short-video exclusion and quickies categorization
        let duration: number | null = null;
        try {
          duration = await getVideoDurationOnly(video.path);
        } catch (durationErr) {
          console.warn(`Could not get duration for ${video.filename}:`, durationErr);
        }

        // Short video exclusion (<15s)
        if (excludeShortVideos && duration !== null && duration < SHORT_VIDEO_THRESHOLD) {
          if (deleteShortVideos) {
            try {
              await unlink(video.path);
              report({ type: 'file_deleted', filename: video.filename, reason: 'Too short (under 15s)' });
              results.shortVideos.deleted++;
            } catch (deleteErr) {
              report({ type: 'file_error', filename: video.filename, error: `Failed to delete: ${deleteErr instanceof Error ? deleteErr.message : 'Unknown error'}` });
              results.videos.failed++;
            }
          } else {
            report({ type: 'file_skipped', filename: video.filename, reason: 'Too short (under 15s)' });
            results.shortVideos.skipped++;
          }
          continue;
        }

        // Categorize: highlight → curated, <60s → quickies, else → videos
        const isHighlight = video.filename.toLowerCase().includes('highlight');
        const category: 'curated' | 'quickies' | 'videos' = isHighlight
          ? 'curated'
          : (duration !== null && duration < 60) ? 'quickies' : 'videos';
        const destDir = CATEGORY_PATHS[category];

        const destPath = join(destDir, video.filename);

        if (existsSync(destPath)) {
          report({ type: 'file_skipped', filename: video.filename, reason: 'Already exists' });
          continue;
        }

        if (!existsSync(destDir)) {
          await mkdir(destDir, { recursive: true });
        }

        if (destructive) {
          try {
            await rename(video.path, destPath);
          } catch {
            await copyFile(video.path, destPath);
            await unlink(video.path);
          }
        } else {
          await copyFile(video.path, destPath);
        }

        const metadata = await getVideoMetadata(destPath);
        const orientation = metadata.width > metadata.height ? 'H' : 'V';

        const thumbFilename = `public_${Date.now()}_${video.filename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        await generateThumbnail(destPath, thumbPath, metadata.duration);

        const [insertedMedia] = await db.insert(schema.publicMedia).values({
          path: destPath,
          filename: video.filename,
          category,
          durationSeconds: Math.round(metadata.duration),
          quality: getQualityFromResolution(metadata.width, metadata.height),
          orientation,
          thumbnailPath: `/admin/public-media/thumbnail/${encodeURIComponent(thumbFilename)}`,
          isLocked: !isHighlight,
          lockedAt: isHighlight ? undefined : new Date(),
          createdAt: new Date(),
        }).returning();

        if (tagIds && tagIds.length > 0) {
          for (const tagId of tagIds) {
            try {
              await db.insert(schema.publicMediaTags).values({
                mediaId: insertedMedia.id,
                tagId,
                addedAt: new Date(),
              }).onConflictDoNothing();
            } catch (tagErr) {
              console.error('Failed to add tag:', tagErr);
            }
          }
        }

        try {
          await autoTagPublicMediaWithPerformers(insertedMedia.id, video.path);
        } catch (perfErr) {
          console.warn('Auto-tagging performers failed:', perfErr);
        }

        try {
          const compilation = await db.query.digestCompilations.findFirst({
            where: eq(schema.digestCompilations.path, video.path),
          });

          if (compilation?.tags && compilation.tags.length > 0) {
            const formalTags = await matchTagsToFormalTaxonomy(compilation.tags);

            for (const tag of formalTags) {
              try {
                await db.insert(schema.publicMediaTags).values({
                  mediaId: insertedMedia.id,
                  tagId: tag.tagId,
                  addedAt: new Date(),
                }).onConflictDoNothing();
              } catch (tagErr) {
                // Ignore duplicate tag errors
              }
            }

            if (formalTags.length > 0) {
              console.log(`[Publish] Inherited ${formalTags.length} tags from compilation ${compilation.id}`);
            }
          }
        } catch (inheritErr) {
          console.warn('Compilation tag inheritance failed:', inheritErr);
        }

        try {
          await db.insert(schema.publishedInboxFiles).values({
            sourceInboxPath: video.path,
            filename: video.filename,
            publishedToPath: destPath,
            publicMediaId: insertedMedia.id,
            fileType: 'video',
          });
        } catch (trackErr) {
          console.warn('Failed to track published video:', trackErr);
        }

        results.videos.published++;
        report({ type: 'file_complete', filename: video.filename, category, success: true });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.videos.failed++;
        report({ type: 'file_error', filename: video.filename, category, error: errorMsg });
      }
    }

    report({ type: 'phase_complete', phase: 'publish_videos', stats: results.videos });
  }

  // Phase 5: Run Scans
  if (runScansAfter) {
    report({ type: 'phase_start', phase: 'scans', message: 'Running library scans...' });

    try {
      const [libraryScanJob] = await db.insert(schema.jobs).values({
        type: 'scan',
        status: 'pending',
        params: {},
        createdAt: new Date(),
      }).returning();
      setImmediate(() => executeJob(libraryScanJob.id));
      results.scans.library = true;

      const [publicScanJob] = await db.insert(schema.jobs).values({
        type: 'public_scan',
        status: 'pending',
        params: {},
        createdAt: new Date(),
      }).returning();
      setImmediate(() => executeJob(publicScanJob.id));
      results.scans.public = true;

      report({ type: 'phase_complete', phase: 'scans', success: true });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      report({ type: 'phase_complete', phase: 'scans', success: false, error: errorMsg });
    }
  }

  report({ type: 'complete', results });
  return results;
}
