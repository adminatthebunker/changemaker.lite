import { FastifyInstance, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, asc, isNull, isNotNull, and, or, inArray, count, sql, lte, gte } from 'drizzle-orm';
import { adminMiddleware } from '../middleware/auth.js';
import {
  findSimilarFaces,
  suggestPerformerMatches,
  groupUnknownFaces,
  groupUnknownFacesEnhanced,
  cosineSimilarity,
  calculatePerformerEmbedding,
  SAME_PERSON_THRESHOLD,
  HIGH_CONFIDENCE_THRESHOLD,
  GROUPING_THRESHOLD,
  type EnhancedFaceGroup,
  type GroupingOptions,
} from '../services/faceSimilarity.js';
import {
  updatePerformerCentroid,
  refreshAllCentroids,
} from '../services/performerCentroidManager.js';
import type { FaceStatus } from '../db/schema.js';
import { cropFace, ensureFaceCropsDir } from '../services/faceCropper.js';
import { createReadStream, existsSync } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';

const FACE_CROPS_DIR = process.env.FACE_CROPS_DIR || '/app/data/face_crops';
const PERFORMERS_CATEGORY_NAME = 'Performers';

// Helper to generate URL-friendly slug from name
export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Get or create the "Performers" tag category and create a tag for the performer.
 * This allows filtering videos by performer using the existing tag system.
 */
export async function createPerformerTag(performerName: string): Promise<number> {
  // Get or create the Performers category
  let category = await db.query.tagCategories.findFirst({
    where: eq(schema.tagCategories.name, PERFORMERS_CATEGORY_NAME),
  });

  if (!category) {
    // Get the highest display order
    const [maxOrder] = await db
      .select({ maxOrder: sql<number>`COALESCE(MAX(${schema.tagCategories.displayOrder}), 0)` })
      .from(schema.tagCategories);

    const [newCategory] = await db.insert(schema.tagCategories).values({
      name: PERFORMERS_CATEGORY_NAME,
      displayOrder: (maxOrder?.maxOrder || 0) + 1,
    }).returning();
    category = newCategory;
  }

  // Check if tag already exists for this performer
  let tag = await db.query.tags.findFirst({
    where: and(
      eq(schema.tags.categoryId, category.id),
      eq(schema.tags.name, performerName)
    ),
  });

  if (!tag) {
    // Get the highest display order in this category
    const [maxTagOrder] = await db
      .select({ maxOrder: sql<number>`COALESCE(MAX(${schema.tags.displayOrder}), 0)` })
      .from(schema.tags)
      .where(eq(schema.tags.categoryId, category.id));

    const [newTag] = await db.insert(schema.tags).values({
      categoryId: category.id,
      name: performerName,
      displayOrder: (maxTagOrder?.maxOrder || 0) + 1,
    }).returning();
    tag = newTag;
  }

  return tag.id;
}

export async function facesRoutes(fastify: FastifyInstance) {
  // ==========================================
  // Static File Serving for Face Crops
  // ==========================================

  // Serve face crop images
  fastify.get('/faces/crops/*', async (request, reply) => {
    const { '*': filePath } = request.params as { '*': string };
    const fullPath = path.join(FACE_CROPS_DIR, filePath);

    // Security: ensure path is within FACE_CROPS_DIR
    if (!fullPath.startsWith(FACE_CROPS_DIR)) {
      return reply.status(403).send({ error: 'Access denied' });
    }

    if (!existsSync(fullPath)) {
      return reply.status(404).send({ error: 'Face crop not found' });
    }

    const stats = await stat(fullPath);
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Content-Length', stats.size);
    reply.header('Cache-Control', 'public, max-age=86400'); // Cache for 1 day

    return reply.send(createReadStream(fullPath));
  });

  // ==========================================
  // Admin Routes - Face Management
  // ==========================================

  // Get all faces grouped by performer
  fastify.get('/admin/faces', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      filter?: 'all' | 'unknown' | 'named';
      search?: string;
      limit?: string;
      offset?: string;
      excludeMultiFace?: string; // If 'true', exclude faces from frames with 2+ faces
      groupByClip?: string; // If 'true', only show best face per clip from videos with clips
    };

    const filter = query.filter || 'all';
    const search = query.search?.toLowerCase();
    const limit = Math.min(parseInt(query.limit || '100'), 500);
    const offset = parseInt(query.offset || '0');
    const excludeMultiFace = query.excludeMultiFace === 'true';
    const groupByClip = query.groupByClip === 'true';

    // Get performers with face counts (always needed for context)
    const performers = await db
      .select({
        id: schema.performers.id,
        name: schema.performers.name,
        slug: schema.performers.slug,
        gender: schema.performers.gender,
        primaryFaceId: schema.performers.primaryFaceId,
        faceCount: schema.performers.faceCount,
        videoCount: schema.performers.videoCount,
        isPublic: schema.performers.isPublic,
        tagId: schema.performers.tagId,
      })
      .from(schema.performers)
      .orderBy(desc(schema.performers.faceCount));

    // Filter performers by search term if provided
    const filteredPerformers = search
      ? performers.filter(p => p.name.toLowerCase().includes(search))
      : performers;

    // Get unknown face count
    const [{ unknownCount }] = await db
      .select({ unknownCount: count() })
      .from(schema.performerFaces)
      .where(isNull(schema.performerFaces.performerId));

    // Get total face count
    const [{ totalCount }] = await db
      .select({ totalCount: count() })
      .from(schema.performerFaces);

    // Fetch faces based on filter - for 'all', fetch both separately to ensure we get unknown faces
    let unknownFaces: (typeof schema.performerFaces.$inferSelect & { clipId?: number; clipStartTime?: number; clipEndTime?: number })[] = [];
    const performerFacesMap = new Map<number, typeof schema.performerFaces.$inferSelect[]>();

    if (filter === 'all' || filter === 'unknown') {
      if (groupByClip) {
        // Group by clip mode: only show best face per clip from videos with clips
        // This dramatically reduces faces to review
        const clipFaces = await db
          .select({
            face: schema.performerFaces,
            clipId: schema.digestSelectedClips.id,
            clipStartTime: schema.digestSelectedClips.startTime,
            clipEndTime: schema.digestSelectedClips.endTime,
          })
          .from(schema.performerFaces)
          .innerJoin(
            schema.digestSelectedClips,
            and(
              eq(schema.performerFaces.sourceDigestId, schema.digestSelectedClips.digestId),
              gte(schema.performerFaces.frameTimestamp, schema.digestSelectedClips.startTime),
              lte(schema.performerFaces.frameTimestamp, schema.digestSelectedClips.endTime)
            )
          )
          .where(
            and(
              isNull(schema.performerFaces.performerId),
              or(
                isNull(schema.performerFaces.status),
                eq(schema.performerFaces.status, 'pending')
              )
            )
          )
          .orderBy(desc(schema.performerFaces.detectionScore));

        // Group by clip and pick the best face per clip
        const bestFacePerClip = new Map<number, typeof clipFaces[0]>();
        for (const row of clipFaces) {
          if (!bestFacePerClip.has(row.clipId)) {
            bestFacePerClip.set(row.clipId, row);
          }
        }

        // Convert to array with clip info attached
        unknownFaces = Array.from(bestFacePerClip.values()).map(row => ({
          ...row.face,
          clipId: row.clipId,
          clipStartTime: row.clipStartTime,
          clipEndTime: row.clipEndTime,
        }));
      } else {
        // Standard mode: fetch all unknown faces
        // Build where conditions for unknown faces
        const unknownConditions = [isNull(schema.performerFaces.performerId)];

        // Exclude multi-face frames if requested
        if (excludeMultiFace) {
          unknownConditions.push(
            or(
              isNull(schema.performerFaces.facesInFrame),
              lte(schema.performerFaces.facesInFrame, 1)
            )!
          );
        }

        // Always fetch unknown faces when showing 'all' or 'unknown'
        unknownFaces = await db.query.performerFaces.findMany({
          where: and(...unknownConditions),
          orderBy: [desc(schema.performerFaces.detectionScore)],
          limit: filter === 'unknown' ? limit : Math.min(limit, 200), // More unknown faces for 'all' view
          offset: filter === 'unknown' ? offset : 0,
        });
      }
    }

    if (filter === 'all' || filter === 'named') {
      // Fetch named faces - get sample faces for each performer
      const namedFaces = await db.query.performerFaces.findMany({
        where: isNotNull(schema.performerFaces.performerId),
        orderBy: [desc(schema.performerFaces.detectionScore)],
        limit: filter === 'named' ? limit : 200, // Sample of named faces
        offset: filter === 'named' ? offset : 0,
      });

      // Group by performer
      for (const face of namedFaces) {
        if (face.performerId) {
          const existing = performerFacesMap.get(face.performerId) || [];
          existing.push(face);
          performerFacesMap.set(face.performerId, existing);
        }
      }
    }

    // Add faces to performers
    const performersWithFaces = filteredPerformers.map(p => ({
      ...p,
      faces: performerFacesMap.get(p.id) || [],
    }));

    return {
      performers: performersWithFaces,
      unknownFaces,
      stats: {
        totalFaces: totalCount,
        unknownFaces: unknownCount,
        namedFaces: totalCount - unknownCount,
        performerCount: performers.length,
        groupByClip,
        clipFacesCount: groupByClip ? unknownFaces.length : undefined,
      },
    };
  });

  // Get a single face with suggestions
  fastify.get('/admin/faces/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const faceId = parseInt(id);

    const face = await db.query.performerFaces.findFirst({
      where: eq(schema.performerFaces.id, faceId),
    });

    if (!face) {
      return reply.status(404).send({ error: 'Face not found' });
    }

    // Get performer suggestions based on embedding similarity
    const suggestions = await suggestPerformerMatches(faceId);

    // Get performer info if assigned
    let performer = null;
    if (face.performerId) {
      performer = await db.query.performers.findFirst({
        where: eq(schema.performers.id, face.performerId),
      });
    }

    return {
      face,
      performer,
      suggestions,
    };
  });

  // Update a face (assign to performer, verify, etc.)
  fastify.put('/admin/faces/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const faceId = parseInt(id);
    const body = request.body as {
      performerId?: number | null;
      performerName?: string;
      isVerified?: boolean;
    };

    const face = await db.query.performerFaces.findFirst({
      where: eq(schema.performerFaces.id, faceId),
    });

    if (!face) {
      return reply.status(404).send({ error: 'Face not found' });
    }

    let performerId = body.performerId;

    // If performerName is provided, find or create performer
    if (body.performerName && body.performerName.trim()) {
      const name = body.performerName.trim();
      const slug = generateSlug(name);

      // Check if performer already exists
      let performer = await db.query.performers.findFirst({
        where: eq(schema.performers.name, name),
      });

      if (!performer) {
        // Create tag for performer
        const tagId = await createPerformerTag(name);

        // Create new performer
        const [newPerformer] = await db.insert(schema.performers).values({
          name,
          slug,
          gender: face.gender,
          faceCount: 1,
          tagId,
        }).returning();
        performer = newPerformer;
      }

      performerId = performer.id;
    }

    // Update the face
    const updateData: Partial<schema.PerformerFace> = {
      updatedAt: new Date(),
    };

    if (performerId !== undefined) {
      updateData.performerId = performerId;
      // Set status to 'assigned' when assigning to a performer
      if (performerId !== null) {
        updateData.status = 'assigned' as FaceStatus;
      }
    }

    if (body.isVerified !== undefined) {
      updateData.isVerified = body.isVerified;
    }

    await db.update(schema.performerFaces)
      .set(updateData)
      .where(eq(schema.performerFaces.id, faceId));

    // Update performer face counts and centroids
    if (performerId) {
      await updatePerformerFaceCount(performerId);
      // Link performer to source video and any clips from the digest
      await linkPerformerToSourceVideos(performerId, [faceId]);
      // Update centroid embedding for improved matching
      await updatePerformerCentroid(performerId);
    }
    if (face.performerId && face.performerId !== performerId) {
      await updatePerformerFaceCount(face.performerId);
      // Update old performer's centroid after face removal
      await updatePerformerCentroid(face.performerId);
    }

    return { success: true };
  });

  // Merge multiple faces into a single performer
  fastify.post('/admin/faces/merge', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      faceIds: number[];
      performerName: string;
      primaryFaceId?: number;
    };

    if (!body.faceIds || body.faceIds.length === 0) {
      return reply.status(400).send({ error: 'faceIds required' });
    }

    if (!body.performerName?.trim()) {
      return reply.status(400).send({ error: 'performerName required' });
    }

    const name = body.performerName.trim();
    const slug = generateSlug(name);

    // Find or create performer
    let performer = await db.query.performers.findFirst({
      where: eq(schema.performers.name, name),
    });

    if (!performer) {
      // Get gender from first face
      const firstFace = await db.query.performerFaces.findFirst({
        where: eq(schema.performerFaces.id, body.faceIds[0]),
      });

      // Create tag for performer
      const tagId = await createPerformerTag(name);

      const [newPerformer] = await db.insert(schema.performers).values({
        name,
        slug,
        gender: firstFace?.gender,
        primaryFaceId: body.primaryFaceId || body.faceIds[0],
        faceCount: body.faceIds.length,
        tagId,
      }).returning();
      performer = newPerformer;
    }

    // Track old performer IDs to update their counts
    const oldPerformerIds = new Set<number>();

    // Get current performer assignments
    const faces = await db.query.performerFaces.findMany({
      where: inArray(schema.performerFaces.id, body.faceIds),
      columns: { id: true, performerId: true },
    });

    for (const face of faces) {
      if (face.performerId) {
        oldPerformerIds.add(face.performerId);
      }
    }

    // Update all faces to point to this performer
    await db.update(schema.performerFaces)
      .set({
        performerId: performer.id,
        isVerified: true,
        updatedAt: new Date(),
      })
      .where(inArray(schema.performerFaces.id, body.faceIds));

    // Update performer face count and primary face
    await db.update(schema.performers)
      .set({
        faceCount: body.faceIds.length,
        primaryFaceId: body.primaryFaceId || body.faceIds[0],
        updatedAt: new Date(),
      })
      .where(eq(schema.performers.id, performer.id));

    // Update old performer counts and centroids
    for (const oldId of oldPerformerIds) {
      if (oldId !== performer.id) {
        await updatePerformerFaceCount(oldId);
        await updatePerformerCentroid(oldId);
      }
    }

    // Link performer to source videos and any clips from digests
    await linkPerformerToSourceVideos(performer.id, body.faceIds);

    // Update centroid for merged performer
    await updatePerformerCentroid(performer.id);

    return { success: true, performer };
  });

  // Delete a face
  fastify.delete('/admin/faces/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const faceId = parseInt(id);

    const face = await db.query.performerFaces.findFirst({
      where: eq(schema.performerFaces.id, faceId),
    });

    if (!face) {
      return reply.status(404).send({ error: 'Face not found' });
    }

    const performerId = face.performerId;

    await db.delete(schema.performerFaces)
      .where(eq(schema.performerFaces.id, faceId));

    // Update performer face count
    if (performerId) {
      await updatePerformerFaceCount(performerId);
    }

    return { success: true };
  });

  // Get suggested face groups (cluster unknown faces by similarity)
  // Uses centroid-based clustering with filtering options
  fastify.get('/admin/faces/groups', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      minSize?: string;
      maxFacesInFrame?: string;    // Filter: only faces from frames with <= this many faces
      excludeMultiFace?: string;   // Shorthand: if 'true', sets maxFacesInFrame=1
      minDetectionScore?: string;  // Filter: minimum detection score
    };

    const minSize = parseInt(query.minSize || '1');

    // Build grouping options
    const groupingOptions: GroupingOptions = {
      threshold: GROUPING_THRESHOLD,
      excludeIgnored: true,
    };

    // Handle multi-face filtering
    if (query.excludeMultiFace === 'true') {
      groupingOptions.maxFacesInFrame = 1;
    } else if (query.maxFacesInFrame) {
      groupingOptions.maxFacesInFrame = parseInt(query.maxFacesInFrame);
    }

    if (query.minDetectionScore) {
      groupingOptions.minDetectionScore = parseFloat(query.minDetectionScore);
    }

    // Use the enhanced centroid-based grouping algorithm
    const groups = await groupUnknownFacesEnhanced(groupingOptions);

    // Filter by minimum size if specified
    const filteredGroups = minSize > 1
      ? groups.filter(g => g.count >= minSize)
      : groups;

    // Calculate stats
    const totalFaces = filteredGroups.reduce((sum, g) => sum + g.count, 0);
    const singletonCount = groups.filter(g => g.count === 1).length;

    return {
      groups: filteredGroups,
      stats: {
        totalGroups: filteredGroups.length,
        totalFaces,
        singletonCount,
        threshold: GROUPING_THRESHOLD,
        filters: {
          maxFacesInFrame: groupingOptions.maxFacesInFrame ?? null,
          minDetectionScore: groupingOptions.minDetectionScore ?? null,
        },
      },
    };
  });

  // Get stats about multi-face frames
  fastify.get('/admin/faces/multi-face-stats', { preHandler: adminMiddleware }, async () => {
    // Get counts grouped by facesInFrame
    const stats = await db
      .select({
        facesInFrame: schema.performerFaces.facesInFrame,
        count: count(),
      })
      .from(schema.performerFaces)
      .where(isNull(schema.performerFaces.performerId))
      .groupBy(schema.performerFaces.facesInFrame)
      .orderBy(schema.performerFaces.facesInFrame);

    // Calculate totals
    const singleFaceCount = stats.find(s => s.facesInFrame === 1 || s.facesInFrame === null)?.count || 0;
    const multiFaceCount = stats
      .filter(s => s.facesInFrame !== null && s.facesInFrame > 1)
      .reduce((sum, s) => sum + s.count, 0);

    return {
      stats,
      summary: {
        singleFaceFrames: singleFaceCount,
        multiFaceFrames: multiFaceCount,
        total: singleFaceCount + multiFaceCount,
      },
    };
  });

  // Ignore/skip a face (removes from grouping)
  fastify.post('/admin/faces/:id/ignore', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const faceId = parseInt(id);

    const face = await db.query.performerFaces.findFirst({
      where: eq(schema.performerFaces.id, faceId),
    });

    if (!face) {
      return reply.status(404).send({ error: 'Face not found' });
    }

    await db.update(schema.performerFaces)
      .set({
        status: 'ignored' as FaceStatus,
        updatedAt: new Date(),
      })
      .where(eq(schema.performerFaces.id, faceId));

    return { success: true };
  });

  // Skip a face (similar to ignore but semantic difference - temporary skip vs permanent ignore)
  fastify.post('/admin/faces/:id/skip', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const faceId = parseInt(id);

    const face = await db.query.performerFaces.findFirst({
      where: eq(schema.performerFaces.id, faceId),
    });

    if (!face) {
      return reply.status(404).send({ error: 'Face not found' });
    }

    await db.update(schema.performerFaces)
      .set({
        status: 'skipped' as FaceStatus,
        updatedAt: new Date(),
      })
      .where(eq(schema.performerFaces.id, faceId));

    return { success: true };
  });

  // Bulk assign faces to a performer (for multi-select drag-and-drop)
  fastify.post('/admin/faces/bulk-assign', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      faceIds: number[];
      performerId: number;
    };

    if (!body.faceIds || body.faceIds.length === 0) {
      return reply.status(400).send({ error: 'faceIds array required' });
    }

    if (!body.performerId) {
      return reply.status(400).send({ error: 'performerId required' });
    }

    // Verify performer exists
    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, body.performerId),
    });

    if (!performer) {
      return reply.status(404).send({ error: 'Performer not found' });
    }

    // Update all faces
    await db.update(schema.performerFaces)
      .set({
        performerId: body.performerId,
        status: 'assigned' as FaceStatus,
        updatedAt: new Date(),
      })
      .where(inArray(schema.performerFaces.id, body.faceIds));

    // Update the performer's face count and centroid
    await updatePerformerFaceCount(body.performerId);
    await updatePerformerCentroid(body.performerId);

    return {
      success: true,
      assignedCount: body.faceIds.length,
      performerName: performer.name,
    };
  });

  // Bulk ignore faces (e.g., all faces from multi-face frames)
  fastify.post('/admin/faces/bulk-ignore', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      faceIds?: number[];
      minFacesInFrame?: number;  // Ignore all faces from frames with >= this many faces
    };

    if (!body.faceIds && !body.minFacesInFrame) {
      return reply.status(400).send({ error: 'Either faceIds or minFacesInFrame required' });
    }

    let affectedCount = 0;

    if (body.faceIds && body.faceIds.length > 0) {
      // Ignore specific faces
      const result = await db.update(schema.performerFaces)
        .set({
          status: 'ignored' as FaceStatus,
          updatedAt: new Date(),
        })
        .where(
          and(
            inArray(schema.performerFaces.id, body.faceIds),
            isNull(schema.performerFaces.performerId) // Only ignore unassigned faces
          )
        );
      affectedCount = body.faceIds.length;
    } else if (body.minFacesInFrame) {
      // Ignore all faces from frames with >= minFacesInFrame faces
      // First, get the count for reporting
      const [{ cnt }] = await db
        .select({ cnt: count() })
        .from(schema.performerFaces)
        .where(
          and(
            isNull(schema.performerFaces.performerId),
            gte(schema.performerFaces.facesInFrame, body.minFacesInFrame)
          )
        );
      affectedCount = cnt;

      // Then update
      await db.update(schema.performerFaces)
        .set({
          status: 'ignored' as FaceStatus,
          updatedAt: new Date(),
        })
        .where(
          and(
            isNull(schema.performerFaces.performerId),
            gte(schema.performerFaces.facesInFrame, body.minFacesInFrame)
          )
        );
    }

    return { success: true, affectedCount };
  });

  // Restore ignored/skipped faces back to pending
  fastify.post('/admin/faces/bulk-restore', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      faceIds?: number[];
      status?: 'ignored' | 'skipped' | 'all';  // Restore faces with this status
    };

    if (!body.faceIds && !body.status) {
      return reply.status(400).send({ error: 'Either faceIds or status required' });
    }

    let affectedCount = 0;

    if (body.faceIds && body.faceIds.length > 0) {
      await db.update(schema.performerFaces)
        .set({
          status: 'pending' as FaceStatus,
          updatedAt: new Date(),
        })
        .where(inArray(schema.performerFaces.id, body.faceIds));
      affectedCount = body.faceIds.length;
    } else if (body.status) {
      // Get count first
      const conditions = [isNull(schema.performerFaces.performerId)];
      if (body.status !== 'all') {
        conditions.push(eq(schema.performerFaces.status, body.status));
      } else {
        conditions.push(
          or(
            eq(schema.performerFaces.status, 'ignored'),
            eq(schema.performerFaces.status, 'skipped')
          )!
        );
      }

      const [{ cnt }] = await db
        .select({ cnt: count() })
        .from(schema.performerFaces)
        .where(and(...conditions));
      affectedCount = cnt;

      await db.update(schema.performerFaces)
        .set({
          status: 'pending' as FaceStatus,
          updatedAt: new Date(),
        })
        .where(and(...conditions));
    }

    return { success: true, affectedCount };
  });

  // Backfill facesInFrame data for existing faces
  // This should be run once after schema migration to populate historical data
  fastify.post('/admin/faces/backfill-faces-in-frame', { preHandler: adminMiddleware }, async () => {
    // This query finds all unique (sourceDigestId, frameIndex) combinations
    // and counts how many faces are in each, then updates all faces with that count

    // Get counts per frame
    const frameCounts = await db
      .select({
        sourceDigestId: schema.performerFaces.sourceDigestId,
        frameIndex: schema.performerFaces.frameIndex,
        faceCount: count(),
      })
      .from(schema.performerFaces)
      .groupBy(schema.performerFaces.sourceDigestId, schema.performerFaces.frameIndex);

    let updatedCount = 0;

    // Update each group
    for (const frame of frameCounts) {
      if (frame.sourceDigestId === null || frame.frameIndex === null) continue;

      await db.update(schema.performerFaces)
        .set({ facesInFrame: frame.faceCount })
        .where(
          and(
            eq(schema.performerFaces.sourceDigestId, frame.sourceDigestId),
            eq(schema.performerFaces.frameIndex, frame.frameIndex)
          )
        );

      updatedCount += frame.faceCount;
    }

    return {
      success: true,
      framesProcessed: frameCounts.length,
      facesUpdated: updatedCount,
    };
  });

  // Split faces from a group (remove outliers or incorrectly grouped faces)
  fastify.post('/admin/faces/groups/split', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      faceIdsToRemove: number[];
    };

    if (!body.faceIdsToRemove || body.faceIdsToRemove.length === 0) {
      return reply.status(400).send({ error: 'faceIdsToRemove required' });
    }

    // The split action just ensures these faces remain ungrouped
    // They will form their own groups or remain singletons on the next clustering
    // Since faces are grouped dynamically (not stored in DB), we don't need to do anything
    // The UI will refetch groups after split to get updated clustering

    return {
      success: true,
      message: `${body.faceIdsToRemove.length} faces will be regrouped on next fetch`,
    };
  });

  // ==========================================
  // Admin Routes - Performer Management
  // ==========================================

  // List all performers
  fastify.get('/admin/performers', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      search?: string;
      limit?: string;
      offset?: string;
    };

    const search = query.search?.toLowerCase();
    const limit = Math.min(parseInt(query.limit || '100'), 500);
    const offset = parseInt(query.offset || '0');

    let performers = await db.query.performers.findMany({
      orderBy: [desc(schema.performers.faceCount)],
      limit,
      offset,
    });

    if (search) {
      performers = performers.filter(p => p.name.toLowerCase().includes(search));
    }

    // Get primary face crop paths
    const performersWithFaces = await Promise.all(
      performers.map(async (p) => {
        let primaryFace = null;
        if (p.primaryFaceId) {
          primaryFace = await db.query.performerFaces.findFirst({
            where: eq(schema.performerFaces.id, p.primaryFaceId),
            columns: { faceCropPath: true },
          });
        }
        return {
          ...p,
          primaryFaceCropPath: primaryFace?.faceCropPath,
        };
      })
    );

    return { performers: performersWithFaces };
  });

  // Create a new performer
  fastify.post('/admin/performers', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      name: string;
      gender?: number;
      isPublic?: boolean;
    };

    if (!body.name?.trim()) {
      return reply.status(400).send({ error: 'name required' });
    }

    const name = body.name.trim();
    const slug = generateSlug(name);

    // Check for duplicate
    const existing = await db.query.performers.findFirst({
      where: eq(schema.performers.name, name),
    });

    if (existing) {
      return reply.status(409).send({ error: 'Performer already exists' });
    }

    // Create tag for performer
    const tagId = await createPerformerTag(name);

    const [performer] = await db.insert(schema.performers).values({
      name,
      slug,
      gender: body.gender,
      isPublic: body.isPublic ?? false,
      tagId,
    }).returning();

    return { performer };
  });

  // Update a performer
  fastify.put('/admin/performers/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const performerId = parseInt(id);
    const body = request.body as {
      name?: string;
      gender?: number;
      isPublic?: boolean;
      primaryFaceId?: number;
    };

    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, performerId),
    });

    if (!performer) {
      return reply.status(404).send({ error: 'Performer not found' });
    }

    const updateData: Partial<schema.Performer> = {
      updatedAt: new Date(),
    };

    if (body.name?.trim()) {
      updateData.name = body.name.trim();
      updateData.slug = generateSlug(body.name.trim());
    }

    if (body.gender !== undefined) {
      updateData.gender = body.gender;
    }

    if (body.isPublic !== undefined) {
      updateData.isPublic = body.isPublic;
    }

    if (body.primaryFaceId !== undefined) {
      updateData.primaryFaceId = body.primaryFaceId;
    }

    await db.update(schema.performers)
      .set(updateData)
      .where(eq(schema.performers.id, performerId));

    return { success: true };
  });

  // Delete a performer
  fastify.delete('/admin/performers/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const performerId = parseInt(id);

    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, performerId),
    });

    if (!performer) {
      return reply.status(404).send({ error: 'Performer not found' });
    }

    // Unassign all faces from this performer
    await db.update(schema.performerFaces)
      .set({ performerId: null })
      .where(eq(schema.performerFaces.performerId, performerId));

    // Delete the performer
    await db.delete(schema.performers)
      .where(eq(schema.performers.id, performerId));

    return { success: true };
  });

  // Set primary face for performer
  fastify.post('/admin/performers/:id/set-primary', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const performerId = parseInt(id);
    const body = request.body as { faceId: number };

    if (!body.faceId) {
      return reply.status(400).send({ error: 'faceId required' });
    }

    // Verify face belongs to performer
    const face = await db.query.performerFaces.findFirst({
      where: and(
        eq(schema.performerFaces.id, body.faceId),
        eq(schema.performerFaces.performerId, performerId)
      ),
    });

    if (!face) {
      return reply.status(400).send({ error: 'Face not found or not assigned to this performer' });
    }

    await db.update(schema.performers)
      .set({ primaryFaceId: body.faceId, updatedAt: new Date() })
      .where(eq(schema.performers.id, performerId));

    return { success: true };
  });

  // Auto-match unassigned faces to a performer based on embedding similarity
  fastify.post('/admin/performers/:id/auto-match', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const performerId = parseInt(id);
    const body = request.body as {
      threshold?: number;  // Similarity threshold (default: HIGH_CONFIDENCE_THRESHOLD = 0.7)
      maxMatches?: number; // Maximum faces to match (default: unlimited)
    };

    const threshold = body.threshold ?? HIGH_CONFIDENCE_THRESHOLD;
    const maxMatches = body.maxMatches;

    // Verify performer exists and has faces
    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, performerId),
    });

    if (!performer) {
      return reply.status(404).send({ error: 'Performer not found' });
    }

    // Calculate the performer's representative embedding from their existing faces
    const performerEmbedding = await calculatePerformerEmbedding(performerId);

    if (!performerEmbedding) {
      return reply.status(400).send({
        error: 'Performer has no faces with embeddings. Assign at least one face first.'
      });
    }

    // Get all unassigned faces with embeddings
    const unassignedFaces = await db.query.performerFaces.findMany({
      where: and(
        isNull(schema.performerFaces.performerId),
        or(
          isNull(schema.performerFaces.status),
          eq(schema.performerFaces.status, 'pending')
        )
      ),
      columns: {
        id: true,
        faceEmbedding: true,
        faceCropPath: true,
      },
    });

    // Find faces that match the performer above the threshold
    const matchingFaces: Array<{ id: number; similarity: number; faceCropPath: string | null }> = [];

    for (const face of unassignedFaces) {
      if (!face.faceEmbedding || face.faceEmbedding.length === 0) continue;

      const similarity = cosineSimilarity(performerEmbedding, face.faceEmbedding);

      if (similarity >= threshold) {
        matchingFaces.push({
          id: face.id,
          similarity,
          faceCropPath: face.faceCropPath,
        });
      }
    }

    // Sort by similarity (highest first) and optionally limit
    matchingFaces.sort((a, b) => b.similarity - a.similarity);
    const facesToAssign = maxMatches ? matchingFaces.slice(0, maxMatches) : matchingFaces;

    if (facesToAssign.length === 0) {
      return {
        success: true,
        matchedCount: 0,
        message: 'No matching faces found above the threshold',
        threshold,
      };
    }

    // Assign all matching faces to the performer with their individual match confidence
    const faceIds = facesToAssign.map(f => f.id);

    // Update each face with its specific match confidence
    for (const face of facesToAssign) {
      await db.update(schema.performerFaces)
        .set({
          performerId,
          status: 'assigned' as FaceStatus,
          matchConfidence: face.similarity,
          updatedAt: new Date(),
        })
        .where(eq(schema.performerFaces.id, face.id));
    }

    // Update performer face count and centroid
    await updatePerformerFaceCount(performerId);
    await updatePerformerCentroid(performerId);

    // Link performer to source videos
    await linkPerformerToSourceVideos(performerId, faceIds);

    return {
      success: true,
      matchedCount: facesToAssign.length,
      performerName: performer.name,
      threshold,
      matches: facesToAssign.map(f => ({
        faceId: f.id,
        similarity: Math.round(f.similarity * 100) / 100,
        faceCropPath: f.faceCropPath,
      })),
    };
  });

  // Refresh all performer centroids - used for migration/maintenance
  fastify.post('/admin/performers/refresh-centroids', { preHandler: adminMiddleware }, async (request) => {
    const body = request.body as {
      performerIds?: number[];  // Optional: refresh only specific performers
      minDetectionScore?: number;  // Override default centroid quality threshold
      maxFacesInFrame?: number;  // Override default max faces in frame
    };

    if (body.performerIds && body.performerIds.length > 0) {
      // Refresh specific performers
      const results = [];
      for (const performerId of body.performerIds) {
        const result = await updatePerformerCentroid(performerId);
        results.push(result);
      }

      return {
        success: true,
        total: body.performerIds.length,
        updated: results.filter(r => r.success && r.centroidFaceCount > 0).length,
        failed: results.filter(r => !r.success).length,
        noFaces: results.filter(r => r.success && r.centroidFaceCount === 0).length,
        results,
      };
    }

    // Refresh all performers
    const result = await refreshAllCentroids();

    return {
      success: true,
      ...result,
      summary: {
        withCentroids: result.results.filter(r => r.centroidFaceCount > 0).length,
        withoutCentroids: result.results.filter(r => r.centroidFaceCount === 0).length,
        avgFacesPerCentroid: result.results.length > 0
          ? Math.round(
              result.results.reduce((sum, r) => sum + r.centroidFaceCount, 0) /
              result.results.filter(r => r.centroidFaceCount > 0).length * 10
            ) / 10
          : 0,
      },
    };
  });

  // Get centroid status for all performers
  fastify.get('/admin/performers/centroid-status', { preHandler: adminMiddleware }, async () => {
    const performers = await db.query.performers.findMany({
      columns: {
        id: true,
        name: true,
        faceCount: true,
        centroidFaceCount: true,
        centroidUpdatedAt: true,
        avgIntraClusterSimilarity: true,
        embeddingVariance: true,
        avgAge: true,
      },
      orderBy: (p, { desc }) => [desc(p.faceCount)],
    });

    const withCentroids = performers.filter(p => (p.centroidFaceCount ?? 0) > 0);
    const withoutCentroids = performers.filter(p => (p.centroidFaceCount ?? 0) === 0);
    const stale = performers.filter(p => {
      if (!p.centroidUpdatedAt) return true;
      if ((p.faceCount ?? 0) !== (p.centroidFaceCount ?? 0)) return true;
      return false;
    });

    return {
      performers: performers.map(p => ({
        id: p.id,
        name: p.name,
        faceCount: p.faceCount,
        centroidFaceCount: p.centroidFaceCount,
        centroidUpdatedAt: p.centroidUpdatedAt,
        avgIntraClusterSimilarity: p.avgIntraClusterSimilarity
          ? Math.round(p.avgIntraClusterSimilarity * 1000) / 1000
          : null,
        embeddingVariance: p.embeddingVariance
          ? Math.round(p.embeddingVariance * 1000) / 1000
          : null,
        avgAge: p.avgAge ? Math.round(p.avgAge) : null,
        needsUpdate: (p.faceCount ?? 0) !== (p.centroidFaceCount ?? 0),
      })),
      stats: {
        total: performers.length,
        withCentroids: withCentroids.length,
        withoutCentroids: withoutCentroids.length,
        stale: stale.length,
      },
    };
  });

  // ==========================================
  // Public Routes - Performer Browsing
  // ==========================================

  // List public performers (for Browse Actors feature)
  fastify.get('/performers', async (request) => {
    const query = request.query as {
      search?: string;
      gender?: string;
      limit?: string;
      offset?: string;
    };

    const search = query.search?.toLowerCase();
    const gender = query.gender ? parseInt(query.gender) : undefined;
    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [eq(schema.performers.isPublic, true)];
    if (gender !== undefined) {
      conditions.push(eq(schema.performers.gender, gender));
    }

    let performers = await db.query.performers.findMany({
      where: and(...conditions),
      orderBy: [desc(schema.performers.videoCount), desc(schema.performers.faceCount)],
      limit,
      offset,
    });

    if (search) {
      performers = performers.filter(p => p.name.toLowerCase().includes(search));
    }

    // Get primary face crop paths
    const performersWithFaces = await Promise.all(
      performers.map(async (p) => {
        let primaryFace = null;
        if (p.primaryFaceId) {
          primaryFace = await db.query.performerFaces.findFirst({
            where: eq(schema.performerFaces.id, p.primaryFaceId),
            columns: { faceCropPath: true },
          });
        }
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          gender: p.gender,
          videoCount: p.videoCount,
          primaryFaceCropPath: primaryFace?.faceCropPath,
        };
      })
    );

    return { performers: performersWithFaces };
  });

  // Get performer details by slug
  fastify.get('/performers/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };

    const performer = await db.query.performers.findFirst({
      where: and(
        eq(schema.performers.slug, slug),
        eq(schema.performers.isPublic, true)
      ),
    });

    if (!performer) {
      return reply.status(404).send({ error: 'Performer not found' });
    }

    // Get primary face
    let primaryFace = null;
    if (performer.primaryFaceId) {
      primaryFace = await db.query.performerFaces.findFirst({
        where: eq(schema.performerFaces.id, performer.primaryFaceId),
        columns: { faceCropPath: true },
      });
    }

    // Get videos featuring this performer (via publicMediaPerformers)
    const mediaLinks = await db.query.publicMediaPerformers.findMany({
      where: eq(schema.publicMediaPerformers.performerId, performer.id),
      columns: { mediaId: true },
    });

    const mediaIds = mediaLinks.map(m => m.mediaId);

    return {
      performer: {
        ...performer,
        primaryFaceCropPath: primaryFace?.faceCropPath,
      },
      videoIds: mediaIds,
    };
  });

  // ==========================================
  // Backfill performers for existing public media
  // ==========================================
  fastify.post('/admin/backfill-performers', { preHandler: [adminMiddleware] }, async (request, reply) => {
    let linked = 0;
    let madePublic = 0;
    const errors: string[] = [];

    // 1. Find all publicMedia entries with zero performer links
    const allMedia = await db.query.publicMedia.findMany({
      columns: { id: true, path: true, filename: true },
    });

    for (const media of allMedia) {
      // Check if already has performers
      const existingLinks = await db.query.publicMediaPerformers.findFirst({
        where: eq(schema.publicMediaPerformers.mediaId, media.id),
      });
      if (existingLinks) continue;

      // Try to link via autoTagPublicMediaWithPerformers (which now has filename fallbacks)
      try {
        const result = await autoTagPublicMediaWithPerformers(media.id, media.path);
        if (result.performersAdded > 0) {
          linked += result.performersAdded;
        }
      } catch (err) {
        errors.push(`Media ${media.id} (${media.filename}): ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }

    // 2. Bulk-set isPublic = true on all performers that have a primaryFaceId (recognized face)
    const updated = await db.update(schema.performers)
      .set({ isPublic: true, updatedAt: new Date() })
      .where(and(
        eq(schema.performers.isPublic, false),
        isNotNull(schema.performers.primaryFaceId)
      ))
      .returning({ id: schema.performers.id });
    madePublic = updated.length;

    return {
      success: true,
      mediaScanned: allMedia.length,
      performersLinked: linked,
      performersMadePublic: madePublic,
      errors: errors.length > 0 ? errors : undefined,
    };
  });
}

// Helper function to update performer face count
async function updatePerformerFaceCount(performerId: number): Promise<void> {
  const [{ faceCount }] = await db
    .select({ faceCount: count() })
    .from(schema.performerFaces)
    .where(eq(schema.performerFaces.performerId, performerId));

  await db.update(schema.performers)
    .set({ faceCount, updatedAt: new Date() })
    .where(eq(schema.performers.id, performerId));

  // If no faces left, optionally delete the performer
  if (faceCount === 0) {
    // Keep performer but with 0 faces - allows manual re-assignment
  }
}

/**
 * Link a performer to their source video's public media entry (if published).
 * Also adds the performer's tag to the public media.
 *
 * @param performerId - The performer ID to link
 * @param faceIds - Face IDs to find source videos from
 */
async function linkPerformerToSourceVideos(performerId: number, faceIds: number[]): Promise<void> {
  // Get performer info including tagId
  const performer = await db.query.performers.findFirst({
    where: eq(schema.performers.id, performerId),
  });

  if (!performer) return;

  // Get source videos from the faces
  const faces = await db.query.performerFaces.findMany({
    where: inArray(schema.performerFaces.id, faceIds),
    columns: { sourceVideo: true, sourceDigestId: true },
  });

  // Collect unique video paths and digest IDs
  const videoPaths = new Set<string>();
  const digestIds = new Set<number>();

  for (const face of faces) {
    if (face.sourceVideo) videoPaths.add(face.sourceVideo);
    if (face.sourceDigestId) digestIds.add(face.sourceDigestId);
  }

  // Find public media entries for these videos
  for (const videoPath of videoPaths) {
    // Try to match by video path - the publicMedia might store the path differently
    const publicMedia = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.path, videoPath),
    });

    if (publicMedia) {
      // Link performer to public media (if not already linked)
      const existingLink = await db.query.publicMediaPerformers.findFirst({
        where: and(
          eq(schema.publicMediaPerformers.mediaId, publicMedia.id),
          eq(schema.publicMediaPerformers.performerId, performerId)
        ),
      });

      if (!existingLink) {
        await db.insert(schema.publicMediaPerformers).values({
          mediaId: publicMedia.id,
          performerId,
        });

        // Update performer video count
        await db.update(schema.performers)
          .set({
            videoCount: sql`${schema.performers.videoCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(schema.performers.id, performerId));
      }

      // Add performer tag to public media (if performer has a tag)
      if (performer.tagId) {
        const existingTag = await db.query.publicMediaTags.findFirst({
          where: and(
            eq(schema.publicMediaTags.mediaId, publicMedia.id),
            eq(schema.publicMediaTags.tagId, performer.tagId)
          ),
        });

        if (!existingTag) {
          await db.insert(schema.publicMediaTags).values({
            mediaId: publicMedia.id,
            tagId: performer.tagId,
          });
        }
      }
    }
  }

  // Also link to any clips generated from these digests
  for (const digestId of digestIds) {
    await linkPerformerToDigestClips(performerId, digestId, performer.tagId);
  }
}

/**
 * Link a performer to clips generated from a specific digest.
 * This ensures abstract clips inherit performer tags.
 *
 * @param performerId - The performer ID to link
 * @param digestId - The source digest ID
 * @param tagId - The performer's tag ID (optional)
 */
async function linkPerformerToDigestClips(
  performerId: number,
  digestId: number,
  tagId: number | null
): Promise<void> {
  // Find clips generated from this digest
  const generatedClips = await db.query.digestGeneratedClips.findMany({
    where: eq(schema.digestGeneratedClips.digestId, digestId),
    columns: { id: true, clipPath: true },
  });

  for (const clip of generatedClips) {
    if (!clip.clipPath) continue;

    // Find if this clip is published as public media
    const publicMedia = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.path, clip.clipPath),
    });

    if (publicMedia) {
      // Link performer to this clip's public media
      const existingLink = await db.query.publicMediaPerformers.findFirst({
        where: and(
          eq(schema.publicMediaPerformers.mediaId, publicMedia.id),
          eq(schema.publicMediaPerformers.performerId, performerId)
        ),
      });

      if (!existingLink) {
        await db.insert(schema.publicMediaPerformers).values({
          mediaId: publicMedia.id,
          performerId,
        });
      }

      // Add performer tag
      if (tagId) {
        const existingTag = await db.query.publicMediaTags.findFirst({
          where: and(
            eq(schema.publicMediaTags.mediaId, publicMedia.id),
            eq(schema.publicMediaTags.tagId, tagId)
          ),
        });

        if (!existingTag) {
          await db.insert(schema.publicMediaTags).values({
            mediaId: publicMedia.id,
            tagId,
          });
        }
      }
    }
  }
}

/**
 * Auto-tag newly published public media with performers from its source.
 * Call this when publishing content to automatically add performer links and tags.
 *
 * This function checks:
 * 1. If the videoPath matches a known digest source video → links performers from that digest's faces
 * 2. If the videoPath matches a generated clip → links performers from that clip's digest
 *
 * @param mediaId - The newly created public media ID
 * @param videoPath - The path to the video file
 */
export async function autoTagPublicMediaWithPerformers(
  mediaId: number,
  videoPath: string
): Promise<{ performersAdded: number; tagsAdded: number }> {
  let performersAdded = 0;
  let tagsAdded = 0;
  let digestId: number | null = null;

  // Check if this is a generated clip
  if (!digestId) {
    const generatedClip = await db.query.digestGeneratedClips.findFirst({
      where: eq(schema.digestGeneratedClips.clipPath, videoPath),
    });

    if (generatedClip) {
      digestId = generatedClip.digestId;
    }
  }

  // If still no digest, try matching by video path in videos table
  if (!digestId) {
    const video = await db.query.videos.findFirst({
      where: eq(schema.videos.path, videoPath),
    });

    if (video) {
      const videoDigest = await db.query.videoDigests.findFirst({
        where: eq(schema.videoDigests.videoId, video.id),
      });

      if (videoDigest) {
        digestId = videoDigest.id;
      }
    }
  }

  // Fallback: Try matching by filename in digestGeneratedClips
  if (!digestId) {
    const filename = path.basename(videoPath);
    const clipByFilename = await db.query.digestGeneratedClips.findFirst({
      where: sql`${schema.digestGeneratedClips.clipPath} LIKE ${'%/' + filename}`,
    });
    if (clipByFilename) digestId = clipByFilename.digestId;
  }

  // Fallback: Try matching by filename in videos table
  if (!digestId) {
    const filename = path.basename(videoPath);
    const videoByFilename = await db.query.videos.findFirst({
      where: sql`${schema.videos.path} LIKE ${'%/' + filename}`,
    });
    if (videoByFilename) {
      const videoDigest = await db.query.videoDigests.findFirst({
        where: eq(schema.videoDigests.videoId, videoByFilename.id),
      });
      if (videoDigest) digestId = videoDigest.id;
    }
  }

  if (!digestId) {
    // No digest found for this video
    return { performersAdded, tagsAdded };
  }

  // Get all named performers from faces detected in this digest
  const faces = await db.query.performerFaces.findMany({
    where: and(
      eq(schema.performerFaces.sourceDigestId, digestId),
      isNotNull(schema.performerFaces.performerId)
    ),
    columns: { performerId: true },
  });

  // Get unique performer IDs
  const performerIds = [...new Set(faces.map(f => f.performerId).filter((id): id is number => id !== null))];

  for (const performerId of performerIds) {
    // Get performer details
    const performer = await db.query.performers.findFirst({
      where: eq(schema.performers.id, performerId),
    });

    if (!performer) continue;

    // Link performer to public media
    const existingLink = await db.query.publicMediaPerformers.findFirst({
      where: and(
        eq(schema.publicMediaPerformers.mediaId, mediaId),
        eq(schema.publicMediaPerformers.performerId, performerId)
      ),
    });

    if (!existingLink) {
      await db.insert(schema.publicMediaPerformers).values({
        mediaId,
        performerId,
      });
      performersAdded++;

      // Update performer video count
      await db.update(schema.performers)
        .set({
          videoCount: sql`${schema.performers.videoCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(schema.performers.id, performerId));
    }

    // Add performer tag to public media
    if (performer.tagId) {
      const existingTag = await db.query.publicMediaTags.findFirst({
        where: and(
          eq(schema.publicMediaTags.mediaId, mediaId),
          eq(schema.publicMediaTags.tagId, performer.tagId)
        ),
      });

      if (!existingTag) {
        await db.insert(schema.publicMediaTags).values({
          mediaId,
          tagId: performer.tagId,
        });
        tagsAdded++;
      }
    }
  }

  return { performersAdded, tagsAdded };
}
