import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, sql, like, and, count, or, inArray, desc, asc } from 'drizzle-orm';
import type { DirectoryType } from '../db/index.js';
import { basename } from 'path';
import { readdirSync } from 'fs';
import { executeJob } from './jobs.js';
import { adminMiddleware } from '../middleware/auth.js';

// Escape SQL LIKE special characters to prevent wildcard injection
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

export async function videosRoutes(fastify: FastifyInstance) {
  // List videos with filtering
  fastify.get('/', async (request, reply) => {
    const query = request.query as {
      studio?: string;
      studios?: string;  // Comma-separated list for multi-select
      directoryType?: string;
      subdirectory?: string;
      subdirectories?: string;  // Comma-separated list for multi-select
      performer?: string;
      orientation?: 'H' | 'V';
      quality?: string;  // Filter by quality (4K, 1440p, 1080p, 720p, 480p, SD)
      hasAudio?: string;
      search?: string;
      limit?: string;
      offset?: string;
      public?: string;  // Filter to only show public videos
      scope?: 'local' | 'public';  // Filter by content scope (local library vs public/compilations)
      sort?: 'date' | 'name' | 'size' | 'duration';  // Sort field
      order?: 'asc' | 'desc';  // Sort order
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    // Build conditions
    const conditions = [];

    // Filter by scope using indexed directoryType column (much faster than LIKE patterns)
    if (query.scope === 'local') {
      // Local library: studios, gifs, private, inbox
      conditions.push(
        inArray(schema.videos.directoryType, ['studios', 'gifs', 'private', 'inbox'])
      );
    } else if (query.scope === 'public') {
      // Public content: curated, playback, compilations, videos, quickies
      conditions.push(
        inArray(schema.videos.directoryType, ['curated', 'playback', 'compilations', 'videos', 'quickies'])
      );
    }

    // Filter to public videos only (for public gallery) - legacy parameter
    // Includes curated, playback, compilations, and videos directories
    if (query.public === 'true') {
      conditions.push(
        inArray(schema.videos.directoryType, ['curated', 'playback', 'compilations', 'videos'])
      );
    }

    // Directory type filter (top-level folder) - uses indexed column
    if (query.directoryType) {
      // Map display names to database values
      const typeMapping: Record<string, DirectoryType> = {
        'Studios': 'studios',
        'GIFs': 'gifs',
        'Private': 'private',
        'Inbox': 'inbox',
        'Curated': 'curated',
        'Playback': 'playback',
        'Compilations': 'compilations',
        'Videos': 'videos',
        'Quickies': 'quickies',
      };
      const dbType = typeMapping[query.directoryType];
      if (dbType) {
        conditions.push(eq(schema.videos.directoryType, dbType));
      }
    }

    // Subdirectory filter (within a directory type) - supports multi-select
    if (query.subdirectories) {
      const subdirList = query.subdirectories.split(',').map(s => s.trim()).filter(Boolean);
      if (subdirList.length > 0) {
        const subdirConditions = subdirList.map(s => like(schema.videos.path, `%/${escapeLikePattern(s)}/%`));
        conditions.push(or(...subdirConditions));
      }
    } else if (query.subdirectory) {
      conditions.push(like(schema.videos.path, `%/${escapeLikePattern(query.subdirectory)}/%`));
    }

    // Multi-studio filter (comma-separated) - filter by path in /studios/ directory
    if (query.studios) {
      const studioList = query.studios.split(',').map(s => s.trim()).filter(Boolean);
      if (studioList.length > 0) {
        const studioConditions = studioList.map(s => like(schema.videos.path, `/media/studios/${escapeLikePattern(s)}/%`));
        conditions.push(or(...studioConditions));
      }
    } else if (query.studio) {
      conditions.push(like(schema.videos.path, `/media/studios/${escapeLikePattern(query.studio)}/%`));
    }
    if (query.performer) {
      conditions.push(like(schema.videos.performer, `%${escapeLikePattern(query.performer)}%`));
    }
    if (query.orientation) {
      conditions.push(eq(schema.videos.orientation, query.orientation));
    }
    if (query.hasAudio !== undefined) {
      conditions.push(eq(schema.videos.hasAudio, query.hasAudio === 'true'));
    }
    if (query.quality) {
      conditions.push(eq(schema.videos.quality, query.quality));
    }
    if (query.search) {
      const escaped = escapeLikePattern(query.search);
      conditions.push(
        sql`(${schema.videos.filename} LIKE ${'%' + escaped + '%'} ESCAPE '\\' OR ${schema.videos.title} LIKE ${'%' + escaped + '%'} ESCAPE '\\')`
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Determine sort order
    const sortOrder = query.order === 'asc' ? asc : desc;
    let orderByColumn;
    switch (query.sort) {
      case 'name':
        orderByColumn = schema.videos.filename;
        break;
      case 'size':
        orderByColumn = schema.videos.fileSize;
        break;
      case 'duration':
        orderByColumn = schema.videos.durationSeconds;
        break;
      case 'date':
      default:
        orderByColumn = schema.videos.createdAt;
        break;
    }

    const [videos, [{ total }]] = await Promise.all([
      db.select()
        .from(schema.videos)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(sortOrder(orderByColumn)),
      db.select({ total: count() })
        .from(schema.videos)
        .where(where),
    ]);

    // Get filenames for the current page of videos
    const filenames = videos.map(v => basename(v.path));
    const videoIds = videos.map(v => v.id);

    // Find which public media entries exist for these filenames
    const publicEntries = filenames.length > 0
      ? await db.select({
          filename: schema.publicMedia.filename,
          category: schema.publicMedia.category,
        })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.filename, filenames))
      : [];

    // Get latest digest status for each video
    // Use a subquery to get the most recent digest per video
    const digestEntries = videoIds.length > 0
      ? await db.select({
          videoId: schema.videoDigests.videoId,
          digestId: schema.videoDigests.id,
          digestStatus: schema.videoDigests.status,
        })
        .from(schema.videoDigests)
        .where(inArray(schema.videoDigests.videoId, videoIds))
        .orderBy(desc(schema.videoDigests.createdAt))
      : [];

    // Build a map of videoId -> latest digest info (first entry per video due to ordering)
    const digestMap = new Map<number, { digestId: number; digestStatus: string }>();
    for (const entry of digestEntries) {
      if (!digestMap.has(entry.videoId)) {
        digestMap.set(entry.videoId, {
          digestId: entry.digestId,
          digestStatus: entry.digestStatus,
        });
      }
    }

    // Build a map of filename -> categories
    const publicDirMap = new Map<string, Set<string>>();
    for (const entry of publicEntries) {
      if (!publicDirMap.has(entry.filename)) {
        publicDirMap.set(entry.filename, new Set());
      }
      publicDirMap.get(entry.filename)!.add(entry.category);
    }

    // Add publicDirs and digest info to each video
    const videosWithPublicInfo = videos.map(video => {
      const digestInfo = digestMap.get(video.id);
      return {
        ...video,
        publicDirs: Array.from(publicDirMap.get(basename(video.path)) || []),
        digestId: digestInfo?.digestId ?? null,
        digestStatus: digestInfo?.digestStatus ?? null,
      };
    });

    return {
      data: videosWithPublicInfo,
      total,
      limit,
      offset,
    };
  });

  // Get video by ID
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const video = await db.query.videos.findFirst({
      where: eq(schema.videos.id, parseInt(id)),
    });

    if (!video) {
      return reply.status(404).send({ error: 'Video not found' });
    }

    return video;
  });

  // Get library statistics
  fastify.get('/stats', async () => {
    const [
      totalResult,
      durationResult,
      studioResult,
      orientationResult,
      qualityResult,
    ] = await Promise.all([
      db.select({ count: count() }).from(schema.videos),
      db.select({ total: sql<number>`COALESCE(SUM(duration_seconds), 0)` }).from(schema.videos),
      db.select({
        studio: schema.videos.studio,
        count: count(),
      }).from(schema.videos).groupBy(schema.videos.studio),
      db.select({
        orientation: schema.videos.orientation,
        count: count(),
      }).from(schema.videos).groupBy(schema.videos.orientation),
      db.select({
        quality: schema.videos.quality,
        count: count(),
      }).from(schema.videos).groupBy(schema.videos.quality),
    ]);

    const byStudio: Record<string, number> = {};
    for (const row of studioResult) {
      if (row.studio) {
        byStudio[row.studio] = row.count;
      }
    }

    const byOrientation = { H: 0, V: 0 };
    for (const row of orientationResult) {
      if (row.orientation === 'H' || row.orientation === 'V') {
        byOrientation[row.orientation] = row.count;
      }
    }

    const byQuality: Record<string, number> = {};
    for (const row of qualityResult) {
      if (row.quality) {
        byQuality[row.quality] = row.count;
      }
    }

    return {
      totalVideos: totalResult[0].count,
      totalDuration: durationResult[0].total,
      byStudio,
      byOrientation,
      byQuality,
    };
  });

  // Trigger library scan (creates a job) - admin only
  fastify.post('/scan', { preHandler: adminMiddleware }, async (request, reply) => {
    const [job] = await db.insert(schema.jobs).values({
      type: 'scan',
      status: 'pending',
      createdAt: new Date(),
    }).returning();

    // Start the job asynchronously
    setImmediate(() => executeJob(job.id));

    return { jobId: job.id, message: 'Scan job created' };
  });

  // Get studios list from filesystem directories
  fastify.get('/studios', async () => {
    const libraryDir = process.env.SOURCE_LIBRARY || '/media/studios';
    const studios: string[] = [];

    try {
      const entries = readdirSync(libraryDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          // Skip special directories
          if (['scripts'].includes(entry.name)) {
            continue;
          }
          studios.push(entry.name);
        }
      }
    } catch (err) {
      console.error('Error reading studios directories:', err);
    }

    return studios.sort((a, b) => a.localeCompare(b));
  });

  // Get directory types (top-level folders) with their subdirectories
  // Optional scope parameter: 'local' for local library only, 'public' for public content only
  fastify.get<{ Querystring: { scope?: 'local' | 'public' } }>('/directory-types', async (request) => {
    const { scope } = request.query;

    const result = await db.select({ path: schema.videos.path })
      .from(schema.videos);

    // Track directory data: subdirectories with video counts
    interface DirData {
      subdirs: Map<string, number>;  // subdirectory name -> video count
      totalVideos: number;
      hasSubdirs: boolean;
      isLocal: boolean;
    }
    const directoryMap = new Map<string, DirData>();

    // Known top-level directories to identify
    // hasSubdirs indicates whether this directory type has subdirectories
    // isLocal indicates whether this is local library content (vs public/compilations)
    const knownTypes = [
      { pattern: '/studios/', label: 'Studios', hasSubdirs: true, isLocal: true },
      { pattern: '/gifs/', label: 'GIFs', hasSubdirs: true, isLocal: true },
      { pattern: '/private/', label: 'Private', hasSubdirs: true, isLocal: true },
      { pattern: '/inbox/', label: 'Inbox', hasSubdirs: true, isLocal: true },
      { pattern: '/public/curated/', label: 'Curated', hasSubdirs: false, isLocal: false },
      { pattern: '/playback/', label: 'Playback', hasSubdirs: false, isLocal: false },
      { pattern: '/compilations/', label: 'Compilations', hasSubdirs: false, isLocal: false },
      { pattern: '/media/videos/', label: 'Videos', hasSubdirs: false, isLocal: false },
      { pattern: '/quickies/', label: 'Quickies', hasSubdirs: false, isLocal: false },
    ];

    // Filter types based on scope parameter
    const filteredTypes = scope
      ? knownTypes.filter(t => scope === 'local' ? t.isLocal : !t.isLocal)
      : knownTypes;

    for (const video of result) {
      for (const type of filteredTypes) {
        if (video.path.includes(type.pattern)) {
          if (!directoryMap.has(type.label)) {
            directoryMap.set(type.label, {
              subdirs: new Map(),
              totalVideos: 0,
              hasSubdirs: type.hasSubdirs,
              isLocal: type.isLocal,
            });
          }

          const dirData = directoryMap.get(type.label)!;
          dirData.totalVideos++;

          // Extract subdirectory name if this type has subdirs
          if (type.hasSubdirs) {
            const afterPattern = video.path.split(type.pattern)[1];
            if (afterPattern) {
              const subdir = afterPattern.split('/')[0];
              if (subdir && !subdir.includes('.')) {  // Exclude files at root level
                dirData.subdirs.set(subdir, (dirData.subdirs.get(subdir) || 0) + 1);
              }
            }
          }
          break;
        }
      }
    }

    // Convert to array format with video counts
    const directoryTypes = Array.from(directoryMap.entries()).map(([type, data]) => ({
      type,
      subdirectories: Array.from(data.subdirs.entries())
        .map(([name, videoCount]) => ({ name, videoCount }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      videoCount: data.totalVideos,
      hasSubdirectories: data.hasSubdirs && data.subdirs.size > 0,
      isLocal: data.isLocal,
    }));

    return directoryTypes.sort((a, b) => a.type.localeCompare(b.type));
  });
}
