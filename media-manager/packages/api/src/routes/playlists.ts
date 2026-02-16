import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, sql, and, desc, asc, inArray } from 'drizzle-orm';
import { sessionBanMiddleware, approvedUserMiddleware, optionalAuthMiddleware } from '../middleware/auth.js';
import { randomUUID } from 'crypto';

interface CreatePlaylistBody {
  name: string;
  description?: string;
  isPublic?: boolean;
}

interface UpdatePlaylistBody {
  name?: string;
  description?: string;
  isPublic?: boolean;
}

interface AddVideoBody {
  mediaId: number;
}

interface ReorderVideosBody {
  items: { mediaId: number; position: number }[];
}

// Helper to get playlist with creator info and featured status
async function getPlaylistWithDetails(playlistId: number, currentUserId?: number) {
  const playlist = await db.query.playlists.findFirst({
    where: eq(schema.playlists.id, playlistId),
  });

  if (!playlist) return null;

  const creator = await db.query.users.findFirst({
    where: eq(schema.users.id, playlist.userId),
  });

  const featured = await db.query.featuredPlaylists.findFirst({
    where: eq(schema.featuredPlaylists.playlistId, playlistId),
  });

  // Get thumbnail from first video if not set
  let thumbnailPath = null;
  if (playlist.thumbnailMediaId) {
    const thumbMedia = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, playlist.thumbnailMediaId),
    });
    thumbnailPath = thumbMedia?.thumbnailPath || null;
  } else {
    // Get first video's thumbnail
    const firstVideo = await db
      .select({ thumbnailPath: schema.publicMedia.thumbnailPath })
      .from(schema.playlistVideos)
      .innerJoin(schema.publicMedia, eq(schema.playlistVideos.mediaId, schema.publicMedia.id))
      .where(eq(schema.playlistVideos.playlistId, playlistId))
      .orderBy(asc(schema.playlistVideos.position))
      .limit(1);
    thumbnailPath = firstVideo[0]?.thumbnailPath || null;
  }

  return {
    id: playlist.id,
    name: playlist.name,
    description: playlist.description,
    isPublic: playlist.isPublic,
    shareToken: playlist.shareToken,
    videoCount: playlist.videoCount || 0,
    totalDurationSeconds: playlist.totalDurationSeconds || 0,
    viewCount: playlist.viewCount || 0,
    thumbnailPath,
    createdAt: playlist.createdAt?.toISOString() || new Date().toISOString(),
    updatedAt: playlist.updatedAt?.toISOString() || null,
    creator: creator ? {
      id: creator.id,
      username: creator.username,
      role: creator.role,
    } : null,
    isFeatured: !!featured,
    featuredPosition: featured?.position ?? null,
    isOwner: currentUserId ? playlist.userId === currentUserId : false,
  };
}

// Helper to update playlist counters
async function updatePlaylistCounters(playlistId: number) {
  const videos = await db
    .select({
      count: sql<number>`count(*)`,
      totalDuration: sql<number>`coalesce(sum(${schema.publicMedia.durationSeconds}), 0)`,
    })
    .from(schema.playlistVideos)
    .innerJoin(schema.publicMedia, eq(schema.playlistVideos.mediaId, schema.publicMedia.id))
    .where(eq(schema.playlistVideos.playlistId, playlistId));

  await db.update(schema.playlists)
    .set({
      videoCount: videos[0]?.count || 0,
      totalDurationSeconds: videos[0]?.totalDuration || 0,
      updatedAt: new Date(),
    })
    .where(eq(schema.playlists.id, playlistId));
}

export async function playlistRoutes(fastify: FastifyInstance) {
  // ==========================================
  // Public Endpoints (No Auth Required)
  // ==========================================

  // Get featured playlists
  fastify.get('/featured', { preHandler: [optionalAuthMiddleware] }, async (request) => {
    const limit = Math.min(parseInt((request.query as { limit?: string }).limit || '10'), 50);
    const offset = parseInt((request.query as { offset?: string }).offset || '0');

    const featured = await db
      .select({
        playlistId: schema.featuredPlaylists.playlistId,
        position: schema.featuredPlaylists.position,
      })
      .from(schema.featuredPlaylists)
      .orderBy(asc(schema.featuredPlaylists.position))
      .limit(limit)
      .offset(offset);

    const playlists = await Promise.all(
      featured.map(f => getPlaylistWithDetails(f.playlistId, request.user?.userId))
    );

    const total = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.featuredPlaylists);

    return {
      data: playlists.filter(p => p !== null && p.isPublic),
      total: total[0]?.count || 0,
    };
  });

  // Get popular playlists
  fastify.get('/popular', { preHandler: [optionalAuthMiddleware] }, async (request) => {
    const limit = Math.min(parseInt((request.query as { limit?: string }).limit || '10'), 50);
    const offset = parseInt((request.query as { offset?: string }).offset || '0');

    const popular = await db
      .select({ id: schema.playlists.id })
      .from(schema.playlists)
      .where(eq(schema.playlists.isPublic, true))
      .orderBy(desc(schema.playlists.viewCount))
      .limit(limit)
      .offset(offset);

    const playlists = await Promise.all(
      popular.map(p => getPlaylistWithDetails(p.id, request.user?.userId))
    );

    const total = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.playlists)
      .where(eq(schema.playlists.isPublic, true));

    return {
      data: playlists.filter(p => p !== null),
      total: total[0]?.count || 0,
    };
  });

  // Get playlist by ID
  fastify.get('/:id', { preHandler: [optionalAuthMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    const playlist = await getPlaylistWithDetails(playlistId, request.user?.userId);

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    // Check access: must be public, owner, or have share token
    if (!playlist.isPublic && !playlist.isOwner) {
      return reply.status(403).send({ error: 'Access denied' });
    }

    // Get videos in playlist
    const videos = await db
      .select({
        id: schema.publicMedia.id,
        path: schema.publicMedia.path,
        filename: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        durationSeconds: schema.publicMedia.durationSeconds,
        quality: schema.publicMedia.quality,
        orientation: schema.publicMedia.orientation,
        thumbnailPath: schema.publicMedia.thumbnailPath,
        viewCount: schema.publicMedia.viewCount,
        upvoteCount: schema.publicMedia.upvoteCount,
        commentCount: schema.publicMedia.commentCount,
        finishCount: schema.publicMedia.finishCount,
        totalWatchTime: schema.publicMedia.totalWatchTime,
        createdAt: schema.publicMedia.createdAt,
        isLocked: schema.publicMedia.isLocked,
        lockedAt: schema.publicMedia.lockedAt,
        lockedBy: schema.publicMedia.lockedBy,
        position: schema.playlistVideos.position,
      })
      .from(schema.playlistVideos)
      .innerJoin(schema.publicMedia, eq(schema.playlistVideos.mediaId, schema.publicMedia.id))
      .where(eq(schema.playlistVideos.playlistId, playlistId))
      .orderBy(asc(schema.playlistVideos.position));

    return {
      ...playlist,
      videos: videos.map(v => ({
        ...v,
        createdAt: v.createdAt?.toISOString() || new Date().toISOString(),
        lockedAt: v.lockedAt?.toISOString() || null,
      })),
    };
  });

  // Get playlist thumbnail
  fastify.get('/:id/thumbnail', async (request, reply) => {
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    // Get thumbnail media ID - either explicit or from first video
    let thumbnailMediaId = playlist.thumbnailMediaId;

    if (!thumbnailMediaId) {
      // Get first video's ID
      const firstVideo = await db
        .select({ mediaId: schema.playlistVideos.mediaId })
        .from(schema.playlistVideos)
        .where(eq(schema.playlistVideos.playlistId, playlistId))
        .orderBy(asc(schema.playlistVideos.position))
        .limit(1);

      thumbnailMediaId = firstVideo[0]?.mediaId || null;
    }

    if (!thumbnailMediaId) {
      return reply.status(404).send({ error: 'No thumbnail available' });
    }

    // Get the media's thumbnail path
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, thumbnailMediaId),
    });

    if (!media?.thumbnailPath) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }

    // Serve the thumbnail file
    const { createReadStream, existsSync, statSync } = await import('fs');
    const { join } = await import('path');

    const thumbnailDir = process.env.THUMBNAILS_PATH || '/app/data/thumbnails';
    const filename = media.thumbnailPath.split('/').pop() || '';
    const filePath = join(thumbnailDir, filename);

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'Thumbnail file not found' });
    }

    const stat = statSync(filePath);
    const stream = createReadStream(filePath);

    return reply
      .header('Content-Type', 'image/jpeg')
      .header('Content-Length', stat.size)
      .header('Cache-Control', 'public, max-age=604800')
      .send(stream);
  });

  // Get playlist by share token
  fastify.get('/share/:token', { preHandler: [optionalAuthMiddleware] }, async (request, reply) => {
    const { token } = request.params as { token: string };

    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.shareToken, token),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    const playlistDetails = await getPlaylistWithDetails(playlist.id, request.user?.userId);

    // Get videos
    const videos = await db
      .select({
        id: schema.publicMedia.id,
        path: schema.publicMedia.path,
        filename: schema.publicMedia.filename,
        category: schema.publicMedia.category,
        durationSeconds: schema.publicMedia.durationSeconds,
        quality: schema.publicMedia.quality,
        orientation: schema.publicMedia.orientation,
        thumbnailPath: schema.publicMedia.thumbnailPath,
        viewCount: schema.publicMedia.viewCount,
        upvoteCount: schema.publicMedia.upvoteCount,
        commentCount: schema.publicMedia.commentCount,
        finishCount: schema.publicMedia.finishCount,
        totalWatchTime: schema.publicMedia.totalWatchTime,
        createdAt: schema.publicMedia.createdAt,
        isLocked: schema.publicMedia.isLocked,
        lockedAt: schema.publicMedia.lockedAt,
        lockedBy: schema.publicMedia.lockedBy,
        position: schema.playlistVideos.position,
      })
      .from(schema.playlistVideos)
      .innerJoin(schema.publicMedia, eq(schema.playlistVideos.mediaId, schema.publicMedia.id))
      .where(eq(schema.playlistVideos.playlistId, playlist.id))
      .orderBy(asc(schema.playlistVideos.position));

    return {
      ...playlistDetails,
      videos: videos.map(v => ({
        ...v,
        createdAt: v.createdAt?.toISOString() || new Date().toISOString(),
        lockedAt: v.lockedAt?.toISOString() || null,
      })),
    };
  });

  // Record playlist view
  fastify.post('/:id/view', { preHandler: [sessionBanMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);
    const deviceId = request.deviceId;

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    if (!deviceId) {
      return reply.status(400).send({ error: 'Device ID required' });
    }

    // Check if playlist exists
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    // Check for existing view
    const existingView = await db.query.playlistViews.findFirst({
      where: and(
        eq(schema.playlistViews.playlistId, playlistId),
        eq(schema.playlistViews.sessionId, deviceId)
      ),
    });

    let isNewView = false;

    if (!existingView) {
      // Ensure session exists
      const session = await db.query.sessions.findFirst({
        where: eq(schema.sessions.id, deviceId),
      });

      if (!session) {
        await db.insert(schema.sessions).values({
          id: deviceId,
          createdAt: new Date(),
          lastSeenAt: new Date(),
        });
      }

      // Record new view
      await db.insert(schema.playlistViews).values({
        playlistId,
        sessionId: deviceId,
        createdAt: new Date(),
      });

      // Increment view count
      await db.update(schema.playlists)
        .set({ viewCount: sql`${schema.playlists.viewCount} + 1` })
        .where(eq(schema.playlists.id, playlistId));

      isNewView = true;
    }

    const updatedPlaylist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    return {
      viewCount: updatedPlaylist?.viewCount || 0,
      isNewView,
    };
  });

  // ==========================================
  // Authenticated User Endpoints (Approved Users)
  // ==========================================

  // Get current user's playlists
  fastify.get('/my', { preHandler: [approvedUserMiddleware] }, async (request) => {
    const userId = request.user!.userId;

    const userPlaylists = await db
      .select({ id: schema.playlists.id })
      .from(schema.playlists)
      .where(eq(schema.playlists.userId, userId))
      .orderBy(desc(schema.playlists.updatedAt));

    const playlists = await Promise.all(
      userPlaylists.map(p => getPlaylistWithDetails(p.id, userId))
    );

    return {
      data: playlists.filter(p => p !== null),
      total: playlists.length,
    };
  });

  // Create new playlist
  fastify.post('/', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { name, description, isPublic } = request.body as CreatePlaylistBody;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return reply.status(400).send({ error: 'Playlist name is required' });
    }

    if (name.length > 100) {
      return reply.status(400).send({ error: 'Playlist name too long (max 100 characters)' });
    }

    if (description && description.length > 500) {
      return reply.status(400).send({ error: 'Description too long (max 500 characters)' });
    }

    const result = await db.insert(schema.playlists).values({
      userId,
      name: name.trim(),
      description: description?.trim() || null,
      isPublic: isPublic || false,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).returning();

    const playlist = await getPlaylistWithDetails(result[0].id, userId);

    return playlist;
  });

  // Update playlist
  fastify.put('/:id', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);
    const { name, description, isPublic } = request.body as UpdatePlaylistBody;

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to edit this playlist' });
    }

    const updates: Partial<typeof schema.playlists.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length === 0) {
        return reply.status(400).send({ error: 'Playlist name cannot be empty' });
      }
      if (name.length > 100) {
        return reply.status(400).send({ error: 'Playlist name too long (max 100 characters)' });
      }
      updates.name = name.trim();
    }

    if (description !== undefined) {
      if (description && description.length > 500) {
        return reply.status(400).send({ error: 'Description too long (max 500 characters)' });
      }
      updates.description = description?.trim() || null;
    }

    if (isPublic !== undefined) {
      updates.isPublic = isPublic;
    }

    await db.update(schema.playlists)
      .set(updates)
      .where(eq(schema.playlists.id, playlistId));

    return await getPlaylistWithDetails(playlistId, userId);
  });

  // Delete playlist
  fastify.delete('/:id', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to delete this playlist' });
    }

    // Delete playlist (cascade will handle playlistVideos, featuredPlaylists, playlistViews)
    await db.delete(schema.playlists)
      .where(eq(schema.playlists.id, playlistId));

    return { success: true };
  });

  // Add video to playlist
  fastify.post('/:id/videos', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);
    const { mediaId } = request.body as AddVideoBody;

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    if (!mediaId || typeof mediaId !== 'number') {
      return reply.status(400).send({ error: 'Media ID is required' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to edit this playlist' });
    }

    // Check video exists
    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Video not found' });
    }

    // Check for duplicate
    const existing = await db.query.playlistVideos.findFirst({
      where: and(
        eq(schema.playlistVideos.playlistId, playlistId),
        eq(schema.playlistVideos.mediaId, mediaId)
      ),
    });

    if (existing) {
      return reply.status(400).send({ error: 'Video already in playlist' });
    }

    // Get next position
    const maxPosition = await db
      .select({ max: sql<number>`coalesce(max(${schema.playlistVideos.position}), -1)` })
      .from(schema.playlistVideos)
      .where(eq(schema.playlistVideos.playlistId, playlistId));

    // Add video
    await db.insert(schema.playlistVideos).values({
      playlistId,
      mediaId,
      position: (maxPosition[0]?.max || -1) + 1,
      addedAt: new Date(),
    });

    // Update counters
    await updatePlaylistCounters(playlistId);

    return await getPlaylistWithDetails(playlistId, userId);
  });

  // Remove video from playlist
  fastify.delete('/:id/videos/:mediaId', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id, mediaId } = request.params as { id: string; mediaId: string };
    const playlistId = parseInt(id);
    const videoId = parseInt(mediaId);

    if (isNaN(playlistId) || isNaN(videoId)) {
      return reply.status(400).send({ error: 'Invalid ID' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to edit this playlist' });
    }

    // Remove video
    await db.delete(schema.playlistVideos)
      .where(and(
        eq(schema.playlistVideos.playlistId, playlistId),
        eq(schema.playlistVideos.mediaId, videoId)
      ));

    // Update counters
    await updatePlaylistCounters(playlistId);

    return await getPlaylistWithDetails(playlistId, userId);
  });

  // Reorder videos in playlist
  fastify.put('/:id/videos/reorder', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);
    const { items } = request.body as ReorderVideosBody;

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array is required' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to edit this playlist' });
    }

    // Update positions
    for (const item of items) {
      if (typeof item.mediaId !== 'number' || typeof item.position !== 'number') {
        continue;
      }
      await db.update(schema.playlistVideos)
        .set({ position: item.position })
        .where(and(
          eq(schema.playlistVideos.playlistId, playlistId),
          eq(schema.playlistVideos.mediaId, item.mediaId)
        ));
    }

    // Update timestamp
    await db.update(schema.playlists)
      .set({ updatedAt: new Date() })
      .where(eq(schema.playlists.id, playlistId));

    return await getPlaylistWithDetails(playlistId, userId);
  });

  // Generate share token
  fastify.post('/:id/share', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized to share this playlist' });
    }

    // Generate new token
    const shareToken = randomUUID();

    await db.update(schema.playlists)
      .set({ shareToken, updatedAt: new Date() })
      .where(eq(schema.playlists.id, playlistId));

    return { shareToken };
  });

  // Revoke share token
  fastify.delete('/:id/share', { preHandler: [approvedUserMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    // Check ownership
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (playlist.userId !== userId) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    await db.update(schema.playlists)
      .set({ shareToken: null, updatedAt: new Date() })
      .where(eq(schema.playlists.id, playlistId));

    return { success: true };
  });
}
