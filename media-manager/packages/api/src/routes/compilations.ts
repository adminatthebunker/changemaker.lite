import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, inArray } from 'drizzle-orm';
import { previewCompilation, getOverlaySources, CompilationParams } from '../services/compilation.js';

export async function compilationsRoutes(fastify: FastifyInstance) {
  // List compilations
  fastify.get('/', async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(parseInt(query.limit || '20'), 100);
    const offset = parseInt(query.offset || '0');

    const compilations = await db.select()
      .from(schema.compilations)
      .orderBy(desc(schema.compilations.createdAt))
      .limit(limit)
      .offset(offset);

    const total = await db.select({ count: schema.compilations.id })
      .from(schema.compilations);

    return { data: compilations, total: total.length, limit, offset };
  });

  // Get compilation by ID
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const compilation = await db.query.compilations.findFirst({
      where: eq(schema.compilations.id, parseInt(id)),
    });

    if (!compilation) {
      return reply.status(404).send({ error: 'Compilation not found' });
    }

    // Get the videos used in this compilation
    const videoIds = compilation.videoIds || [];
    const videos = videoIds.length > 0
      ? await db.select()
          .from(schema.videos)
          .where(inArray(schema.videos.id, videoIds))
      : [];

    return { ...compilation, videos };
  });

  // Preview compilation (shows what videos would be selected)
  fastify.post('/preview', async (request, reply) => {
    const body = request.body as Partial<CompilationParams>;

    if (!body.targetDuration) {
      return reply.status(400).send({ error: 'targetDuration is required' });
    }

    try {
      const preview = await previewCompilation({
        targetDuration: body.targetDuration,
        orientation: body.orientation || 'V',
        minClipDuration: body.minClipDuration || 15,
        maxClipDuration: body.maxClipDuration || 120,
        middleOverlaySource: body.middleOverlaySource,
        includeTags: body.includeTags,
        includeTagsMode: body.includeTagsMode,
        excludeTags: body.excludeTags,
      });

      return {
        clips: preview.clips,
        totalDuration: preview.totalDuration,
        totalDurationFormatted: formatDuration(preview.totalDuration),
        estimatedOutputSize: preview.estimatedOutputSize,
        estimatedOutputSizeFormatted: formatBytes(preview.estimatedOutputSize),
        clipCount: preview.clips.length,
        tagStats: preview.tagStats,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ error: message });
    }
  });

  // Create new compilation (starts a job)
  fastify.post('/', async (request, reply) => {
    const body = request.body as Partial<CompilationParams>;

    if (!body.targetDuration) {
      return reply.status(400).send({ error: 'targetDuration is required' });
    }

    // Create a job for the compilation with all parameters
    const [job] = await db.insert(schema.jobs).values({
      type: 'compilation',
      status: 'pending',
      params: {
        targetDuration: body.targetDuration,
        orientation: body.orientation || 'V',
        minClipDuration: body.minClipDuration || 15,
        maxClipDuration: body.maxClipDuration || 120,
        middleOverlaySource: body.middleOverlaySource,
        resolution: body.resolution || (body.orientation === 'H' ? '1920:1080' : '1080:1920'),
        transitionDuration: body.transitionDuration || 0,
        includeTags: body.includeTags,
        includeTagsMode: body.includeTagsMode,
        excludeTags: body.excludeTags,
      },
      createdAt: new Date(),
    }).returning();

    // Start the job asynchronously
    setImmediate(async () => {
      const { executeJob } = await import('./jobs.js');
      executeJob(job.id);
    });

    return { jobId: job.id, message: 'Compilation job created' };
  });

  // Get available overlay sources
  fastify.get('/sources', async () => {
    try {
      const sources = await getOverlaySources();
      return sources;
    } catch (err) {
      // Fallback to simple studio list
      const result = await db.selectDistinct({ studio: schema.videos.studio })
        .from(schema.videos)
        .where(eq(schema.videos.orientation, 'H'));

      return result
        .filter(r => r.studio)
        .map(r => ({ name: r.studio!, type: 'studio' as const, count: 0 }));
    }
  });

  // Get compilation statistics
  fastify.get('/stats', async () => {
    const compilations = await db.select().from(schema.compilations);

    const totalDuration = compilations.reduce((sum, c) => sum + (c.durationSeconds || 0), 0);
    const totalClips = compilations.reduce((sum, c) => sum + (c.videoIds?.length || 0), 0);

    return {
      totalCompilations: compilations.length,
      totalDuration,
      totalDurationFormatted: formatDuration(totalDuration),
      totalClipsUsed: totalClips,
      averageDuration: compilations.length > 0
        ? Math.floor(totalDuration / compilations.length)
        : 0,
    };
  });

  // Delete a compilation
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const compilationId = parseInt(id);

    const compilation = await db.query.compilations.findFirst({
      where: eq(schema.compilations.id, compilationId),
    });

    if (!compilation) {
      return reply.status(404).send({ error: 'Compilation not found' });
    }

    // Delete from database (file cleanup is manual for safety)
    await db.delete(schema.compilations)
      .where(eq(schema.compilations.id, compilationId));

    return {
      success: true,
      message: `Compilation ${compilationId} deleted. File at ${compilation.path} was not removed.`,
    };
  });
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}h ${m}m ${s}s`;
  }
  return `${m}m ${s}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
