import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, asc, and, inArray, count, sql } from 'drizzle-orm';
import { adminMiddleware, authMiddleware } from '../middleware/auth.js';
import { cache, CACHE_TTL } from '../services/cache.js';

export async function tagsRoutes(fastify: FastifyInstance) {
  // ==========================================
  // Public Routes
  // ==========================================

  // Get all tags grouped by category (for filter UI)
  // Cached for 30 minutes since tags rarely change
  fastify.get('/tags', async () => {
    return cache.getOrCompute('tags:all', CACHE_TTL.LONG, async () => {
      const categories = await db.select()
        .from(schema.tagCategories)
        .orderBy(asc(schema.tagCategories.displayOrder), asc(schema.tagCategories.name));

      const tags = await db.select()
        .from(schema.tags)
        .orderBy(asc(schema.tags.displayOrder), asc(schema.tags.name));

      // Group tags by category
      const categoriesWithTags = categories.map(category => ({
        ...category,
        tags: tags.filter(tag => tag.categoryId === category.id),
      }));

      return { categories: categoriesWithTags };
    });
  });

  // ==========================================
  // User Preferences Routes (auth required)
  // ==========================================

  // Get user's saved tag preferences
  fastify.get('/user/tag-preferences', { preHandler: authMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const preferences = await db.select({
      tagId: schema.userTagPreferences.tagId,
    })
      .from(schema.userTagPreferences)
      .where(eq(schema.userTagPreferences.userId, userId));

    return { tagIds: preferences.map(p => p.tagId) };
  });

  // Save user's tag preferences
  fastify.put('/user/tag-preferences', { preHandler: authMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { tagIds } = request.body as { tagIds: number[] };

    if (!Array.isArray(tagIds)) {
      return reply.status(400).send({ error: 'tagIds must be an array' });
    }

    // Validate that all tag IDs exist
    if (tagIds.length > 0) {
      const existingTags = await db.select({ id: schema.tags.id })
        .from(schema.tags)
        .where(inArray(schema.tags.id, tagIds));

      if (existingTags.length !== tagIds.length) {
        return reply.status(400).send({ error: 'Some tag IDs are invalid' });
      }
    }

    // Delete existing preferences
    await db.delete(schema.userTagPreferences)
      .where(eq(schema.userTagPreferences.userId, userId));

    // Insert new preferences
    if (tagIds.length > 0) {
      await db.insert(schema.userTagPreferences).values(
        tagIds.map(tagId => ({
          userId,
          tagId,
          savedAt: new Date(),
        }))
      );
    }

    return { success: true, tagIds };
  });

  // ==========================================
  // Admin Routes - Categories
  // ==========================================

  // List all categories
  fastify.get('/admin/tags/categories', { preHandler: adminMiddleware }, async () => {
    const categories = await db.select()
      .from(schema.tagCategories)
      .orderBy(asc(schema.tagCategories.displayOrder), asc(schema.tagCategories.name));

    // Get tag counts per category
    const tags = await db.select()
      .from(schema.tags);

    const categoriesWithCounts = categories.map(category => ({
      ...category,
      tagCount: tags.filter(tag => tag.categoryId === category.id).length,
    }));

    return { data: categoriesWithCounts };
  });

  // Create a category
  fastify.post('/admin/tags/categories', { preHandler: adminMiddleware }, async (request, reply) => {
    const { name } = request.body as { name: string };

    if (!name || name.trim().length === 0) {
      return reply.status(400).send({ error: 'Name is required' });
    }

    // Check for duplicate name
    const existing = await db.query.tagCategories.findFirst({
      where: eq(schema.tagCategories.name, name.trim()),
    });

    if (existing) {
      return reply.status(400).send({ error: 'A category with this name already exists' });
    }

    // Get max display order
    const categories = await db.select({ displayOrder: schema.tagCategories.displayOrder })
      .from(schema.tagCategories)
      .orderBy(asc(schema.tagCategories.displayOrder));

    const maxOrder = categories.length > 0
      ? Math.max(...categories.map(c => c.displayOrder))
      : -1;

    const [category] = await db.insert(schema.tagCategories).values({
      name: name.trim(),
      displayOrder: maxOrder + 1,
      createdAt: new Date(),
    }).returning();

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true, category };
  });

  // Update a category
  fastify.put('/admin/tags/categories/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const categoryId = parseInt(id);
    const { name } = request.body as { name: string };

    const category = await db.query.tagCategories.findFirst({
      where: eq(schema.tagCategories.id, categoryId),
    });

    if (!category) {
      return reply.status(404).send({ error: 'Category not found' });
    }

    if (!name || name.trim().length === 0) {
      return reply.status(400).send({ error: 'Name is required' });
    }

    // Check for duplicate name (excluding current)
    const existing = await db.query.tagCategories.findFirst({
      where: and(
        eq(schema.tagCategories.name, name.trim()),
        // Not the current category
      ),
    });

    if (existing && existing.id !== categoryId) {
      return reply.status(400).send({ error: 'A category with this name already exists' });
    }

    await db.update(schema.tagCategories)
      .set({ name: name.trim() })
      .where(eq(schema.tagCategories.id, categoryId));

    // Invalidate tags cache
    cache.invalidate('tags:all');

    const updated = await db.query.tagCategories.findFirst({
      where: eq(schema.tagCategories.id, categoryId),
    });

    return { success: true, category: updated };
  });

  // Delete a category (cascades to tags)
  fastify.delete('/admin/tags/categories/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const categoryId = parseInt(id);

    const category = await db.query.tagCategories.findFirst({
      where: eq(schema.tagCategories.id, categoryId),
    });

    if (!category) {
      return reply.status(404).send({ error: 'Category not found' });
    }

    // Delete category (tags will cascade)
    await db.delete(schema.tagCategories)
      .where(eq(schema.tagCategories.id, categoryId));

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true };
  });

  // Reorder categories
  fastify.put('/admin/tags/categories/reorder', { preHandler: adminMiddleware }, async (request, reply) => {
    const { items } = request.body as { items: { id: number; displayOrder: number }[] };

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array required' });
    }

    for (const item of items) {
      if (typeof item.id !== 'number' || typeof item.displayOrder !== 'number') {
        continue;
      }
      await db.update(schema.tagCategories)
        .set({ displayOrder: item.displayOrder })
        .where(eq(schema.tagCategories.id, item.id));
    }

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true, updated: items.length };
  });

  // ==========================================
  // Admin Routes - Tags
  // ==========================================

  // List all tags (optionally filter by category)
  fastify.get('/admin/tags', { preHandler: adminMiddleware }, async (request) => {
    const { categoryId } = request.query as { categoryId?: string };

    const conditions = [];
    if (categoryId) {
      conditions.push(eq(schema.tags.categoryId, parseInt(categoryId)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const tags = await db.select()
      .from(schema.tags)
      .where(where)
      .orderBy(asc(schema.tags.displayOrder), asc(schema.tags.name));

    // Get usage count for each tag
    const tagUsage = await db.select({
      tagId: schema.publicMediaTags.tagId,
      count: count(),
    })
      .from(schema.publicMediaTags)
      .groupBy(schema.publicMediaTags.tagId);

    const usageMap = new Map(tagUsage.map(t => [t.tagId, t.count]));

    const tagsWithUsage = tags.map(tag => ({
      ...tag,
      usageCount: usageMap.get(tag.id) || 0,
    }));

    return { data: tagsWithUsage };
  });

  // Create a tag
  fastify.post('/admin/tags', { preHandler: adminMiddleware }, async (request, reply) => {
    const { categoryId, name } = request.body as { categoryId: number; name: string };

    if (!categoryId) {
      return reply.status(400).send({ error: 'Category ID is required' });
    }

    if (!name || name.trim().length === 0) {
      return reply.status(400).send({ error: 'Name is required' });
    }

    // Verify category exists
    const category = await db.query.tagCategories.findFirst({
      where: eq(schema.tagCategories.id, categoryId),
    });

    if (!category) {
      return reply.status(404).send({ error: 'Category not found' });
    }

    // Check for duplicate name in same category
    const existing = await db.query.tags.findFirst({
      where: and(
        eq(schema.tags.categoryId, categoryId),
        eq(schema.tags.name, name.trim()),
      ),
    });

    if (existing) {
      return reply.status(400).send({ error: 'A tag with this name already exists in this category' });
    }

    // Get max display order in this category
    const tagsInCategory = await db.select({ displayOrder: schema.tags.displayOrder })
      .from(schema.tags)
      .where(eq(schema.tags.categoryId, categoryId))
      .orderBy(asc(schema.tags.displayOrder));

    const maxOrder = tagsInCategory.length > 0
      ? Math.max(...tagsInCategory.map(t => t.displayOrder))
      : -1;

    const [tag] = await db.insert(schema.tags).values({
      categoryId,
      name: name.trim(),
      displayOrder: maxOrder + 1,
      createdAt: new Date(),
    }).returning();

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true, tag };
  });

  // Update a tag
  fastify.put('/admin/tags/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tagId = parseInt(id);
    const { name, categoryId } = request.body as { name?: string; categoryId?: number };

    const tag = await db.query.tags.findFirst({
      where: eq(schema.tags.id, tagId),
    });

    if (!tag) {
      return reply.status(404).send({ error: 'Tag not found' });
    }

    const updates: Partial<typeof schema.tags.$inferInsert> = {};

    if (name !== undefined) {
      if (name.trim().length === 0) {
        return reply.status(400).send({ error: 'Name cannot be empty' });
      }

      // Check for duplicate name in same category
      const targetCategoryId = categoryId ?? tag.categoryId;
      const existing = await db.query.tags.findFirst({
        where: and(
          eq(schema.tags.categoryId, targetCategoryId),
          eq(schema.tags.name, name.trim()),
        ),
      });

      if (existing && existing.id !== tagId) {
        return reply.status(400).send({ error: 'A tag with this name already exists in this category' });
      }

      updates.name = name.trim();
    }

    if (categoryId !== undefined) {
      // Verify new category exists
      const category = await db.query.tagCategories.findFirst({
        where: eq(schema.tagCategories.id, categoryId),
      });

      if (!category) {
        return reply.status(404).send({ error: 'Category not found' });
      }

      updates.categoryId = categoryId;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(schema.tags)
        .set(updates)
        .where(eq(schema.tags.id, tagId));

      // Invalidate tags cache
      cache.invalidate('tags:all');
    }

    const updated = await db.query.tags.findFirst({
      where: eq(schema.tags.id, tagId),
    });

    return { success: true, tag: updated };
  });

  // Delete a tag
  fastify.delete('/admin/tags/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tagId = parseInt(id);

    const tag = await db.query.tags.findFirst({
      where: eq(schema.tags.id, tagId),
    });

    if (!tag) {
      return reply.status(404).send({ error: 'Tag not found' });
    }

    // Delete tag (cascade will remove from junction tables)
    await db.delete(schema.tags)
      .where(eq(schema.tags.id, tagId));

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true };
  });

  // Reorder tags within a category
  fastify.put('/admin/tags/reorder', { preHandler: adminMiddleware }, async (request, reply) => {
    const { items } = request.body as { items: { id: number; displayOrder: number }[] };

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array required' });
    }

    for (const item of items) {
      if (typeof item.id !== 'number' || typeof item.displayOrder !== 'number') {
        continue;
      }
      await db.update(schema.tags)
        .set({ displayOrder: item.displayOrder })
        .where(eq(schema.tags.id, item.id));
    }

    // Invalidate tags cache
    cache.invalidate('tags:all');

    return { success: true, updated: items.length };
  });

  // ==========================================
  // Admin Routes - Media Tags
  // ==========================================

  // Get tags for a specific media item
  fastify.get('/admin/public-media/:id/tags', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const mediaId = parseInt(id);

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    const mediaTags = await db.select({
      tag: schema.tags,
    })
      .from(schema.publicMediaTags)
      .innerJoin(schema.tags, eq(schema.publicMediaTags.tagId, schema.tags.id))
      .where(eq(schema.publicMediaTags.mediaId, mediaId));

    return { tagIds: mediaTags.map(mt => mt.tag.id), tags: mediaTags.map(mt => mt.tag) };
  });

  // Set tags for a specific media item
  fastify.post('/admin/public-media/:id/tags', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const mediaId = parseInt(id);
    const { tagIds } = request.body as { tagIds: number[] };

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, mediaId),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    if (!Array.isArray(tagIds)) {
      return reply.status(400).send({ error: 'tagIds must be an array' });
    }

    // Validate that all tag IDs exist
    if (tagIds.length > 0) {
      const existingTags = await db.select({ id: schema.tags.id })
        .from(schema.tags)
        .where(inArray(schema.tags.id, tagIds));

      if (existingTags.length !== tagIds.length) {
        return reply.status(400).send({ error: 'Some tag IDs are invalid' });
      }
    }

    // Delete existing tags for this media
    await db.delete(schema.publicMediaTags)
      .where(eq(schema.publicMediaTags.mediaId, mediaId));

    // Insert new tags
    if (tagIds.length > 0) {
      await db.insert(schema.publicMediaTags).values(
        tagIds.map(tagId => ({
          mediaId,
          tagId,
          addedAt: new Date(),
        }))
      );
    }

    return { success: true, tagIds };
  });

  // ==========================================
  // Admin Routes - Digest Suggested Tags
  // ==========================================

  // Approve a suggested tag (creates new tag and links to video)
  fastify.post('/admin/digest-tags/:id/approve', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const suggestedTagId = parseInt(id);
    const userId = request.user?.userId;

    const { approveSuggestedTag } = await import('../services/tagMapper.js');

    try {
      const result = await approveSuggestedTag(suggestedTagId, userId || 0);
      return { success: true, ...result };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to approve tag';
      return reply.status(400).send({ error: message });
    }
  });

  // Map a suggested tag to an existing tag
  fastify.post('/admin/digest-tags/:id/map', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const suggestedTagId = parseInt(id);
    const { tagId } = request.body as { tagId: number };
    const userId = request.user?.userId;

    if (!tagId) {
      return reply.status(400).send({ error: 'tagId is required' });
    }

    const { mapSuggestedTagToExisting } = await import('../services/tagMapper.js');

    try {
      const result = await mapSuggestedTagToExisting(suggestedTagId, tagId, userId || 0);
      return { success: true, ...result };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to map tag';
      return reply.status(400).send({ error: message });
    }
  });

  // Reject a suggested tag
  fastify.post('/admin/digest-tags/:id/reject', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const suggestedTagId = parseInt(id);
    const userId = request.user?.userId;

    const { rejectSuggestedTag } = await import('../services/tagMapper.js');

    try {
      await rejectSuggestedTag(suggestedTagId, userId || 0);
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to reject tag';
      return reply.status(400).send({ error: message });
    }
  });

  // ==========================================
  // Admin Routes - Manual Tag Application
  // ==========================================

  // Get content for manual tag application
  fastify.get('/admin/tags/content', { preHandler: adminMiddleware }, async (request) => {
    const { type, limit: limitStr, offset: offsetStr, search } = request.query as {
      type?: string;
      limit?: string;
      offset?: string;
      search?: string;
    };

    const contentType = type === 'library' ? 'library' : 'public';
    const limit = Math.min(parseInt(limitStr || '50'), 100);
    const offset = parseInt(offsetStr || '0');

    if (contentType === 'public') {
      // Get public media with tag counts
      let query = db.select({
        id: schema.publicMedia.id,
        filename: schema.publicMedia.filename,
        thumbnailPath: schema.publicMedia.thumbnailPath,
      })
        .from(schema.publicMedia)
        .orderBy(asc(schema.publicMedia.filename))
        .limit(limit)
        .offset(offset);

      // Apply search filter if provided
      let items;
      if (search && search.trim()) {
        const searchPattern = `%${search.trim().toLowerCase()}%`;
        items = await db.select({
          id: schema.publicMedia.id,
          filename: schema.publicMedia.filename,
          thumbnailPath: schema.publicMedia.thumbnailPath,
        })
          .from(schema.publicMedia)
          .where(sql`LOWER(${schema.publicMedia.filename}) LIKE ${searchPattern}`)
          .orderBy(asc(schema.publicMedia.filename))
          .limit(limit)
          .offset(offset);
      } else {
        items = await query;
      }

      // Get tag counts for each item
      const mediaIds = items.map(i => i.id);
      const tagCounts = mediaIds.length > 0
        ? await db.select({
            mediaId: schema.publicMediaTags.mediaId,
            count: count(),
          })
            .from(schema.publicMediaTags)
            .where(inArray(schema.publicMediaTags.mediaId, mediaIds))
            .groupBy(schema.publicMediaTags.mediaId)
        : [];

      const countMap = new Map(tagCounts.map(t => [t.mediaId, t.count]));

      // Get total count
      let totalResult;
      if (search && search.trim()) {
        const searchPattern = `%${search.trim().toLowerCase()}%`;
        totalResult = await db.select({ count: count() })
          .from(schema.publicMedia)
          .where(sql`LOWER(${schema.publicMedia.filename}) LIKE ${searchPattern}`);
      } else {
        totalResult = await db.select({ count: count() })
          .from(schema.publicMedia);
      }

      return {
        items: items.map(item => ({
          ...item,
          tagCount: countMap.get(item.id) || 0,
        })),
        total: totalResult[0]?.count || 0,
      };
    } else {
      // Get library videos with tag counts
      let items;
      if (search && search.trim()) {
        const searchPattern = `%${search.trim().toLowerCase()}%`;
        items = await db.select({
          id: schema.videos.id,
          filename: schema.videos.filename,
          thumbnailPath: schema.videos.thumbnailPath,
        })
          .from(schema.videos)
          .where(sql`LOWER(${schema.videos.filename}) LIKE ${searchPattern}`)
          .orderBy(asc(schema.videos.filename))
          .limit(limit)
          .offset(offset);
      } else {
        items = await db.select({
          id: schema.videos.id,
          filename: schema.videos.filename,
          thumbnailPath: schema.videos.thumbnailPath,
        })
          .from(schema.videos)
          .orderBy(asc(schema.videos.filename))
          .limit(limit)
          .offset(offset);
      }

      // Get tag counts for each item
      const videoIds = items.map(i => i.id);
      const tagCounts = videoIds.length > 0
        ? await db.select({
            videoId: schema.videoTags.videoId,
            count: count(),
          })
            .from(schema.videoTags)
            .where(inArray(schema.videoTags.videoId, videoIds))
            .groupBy(schema.videoTags.videoId)
        : [];

      const countMap = new Map(tagCounts.map(t => [t.videoId, t.count]));

      // Get total count
      let totalResult;
      if (search && search.trim()) {
        const searchPattern = `%${search.trim().toLowerCase()}%`;
        totalResult = await db.select({ count: count() })
          .from(schema.videos)
          .where(sql`LOWER(${schema.videos.filename}) LIKE ${searchPattern}`);
      } else {
        totalResult = await db.select({ count: count() })
          .from(schema.videos);
      }

      return {
        items: items.map(item => ({
          ...item,
          tagCount: countMap.get(item.id) || 0,
        })),
        total: totalResult[0]?.count || 0,
      };
    }
  });

  // Bulk apply tags to content
  fastify.post('/admin/tags/bulk-apply', { preHandler: adminMiddleware }, async (request, reply) => {
    const { contentType, contentIds, tagIds, mode } = request.body as {
      contentType: 'public' | 'library';
      contentIds: number[];
      tagIds: number[];
      mode: 'add' | 'replace';
    };

    if (!Array.isArray(contentIds) || contentIds.length === 0) {
      return reply.status(400).send({ error: 'contentIds must be a non-empty array' });
    }

    if (!Array.isArray(tagIds) || tagIds.length === 0) {
      return reply.status(400).send({ error: 'tagIds must be a non-empty array' });
    }

    // Validate tags exist
    const existingTags = await db.select({ id: schema.tags.id })
      .from(schema.tags)
      .where(inArray(schema.tags.id, tagIds));

    if (existingTags.length !== tagIds.length) {
      return reply.status(400).send({ error: 'Some tag IDs are invalid' });
    }

    let applied = 0;
    let skipped = 0;

    if (contentType === 'public') {
      // Validate media IDs exist
      const existingMedia = await db.select({ id: schema.publicMedia.id })
        .from(schema.publicMedia)
        .where(inArray(schema.publicMedia.id, contentIds));

      const validMediaIds = new Set(existingMedia.map(m => m.id));

      for (const mediaId of contentIds) {
        if (!validMediaIds.has(mediaId)) {
          skipped++;
          continue;
        }

        // If replace mode, delete existing tags first
        if (mode === 'replace') {
          await db.delete(schema.publicMediaTags)
            .where(eq(schema.publicMediaTags.mediaId, mediaId));
        }

        // Insert new tags
        for (const tagId of tagIds) {
          try {
            await db.insert(schema.publicMediaTags).values({
              mediaId,
              tagId,
              addedAt: new Date(),
            }).onConflictDoNothing();
            applied++;
          } catch {
            skipped++;
          }
        }
      }
    } else {
      // Library videos
      const existingVideos = await db.select({ id: schema.videos.id })
        .from(schema.videos)
        .where(inArray(schema.videos.id, contentIds));

      const validVideoIds = new Set(existingVideos.map(v => v.id));

      for (const videoId of contentIds) {
        if (!validVideoIds.has(videoId)) {
          skipped++;
          continue;
        }

        // If replace mode, delete existing manual tags first
        if (mode === 'replace') {
          await db.delete(schema.videoTags)
            .where(and(
              eq(schema.videoTags.videoId, videoId),
              eq(schema.videoTags.source, 'manual')
            ));
        }

        // Insert new tags
        for (const tagId of tagIds) {
          try {
            await db.insert(schema.videoTags).values({
              videoId,
              tagId,
              source: 'manual',
              createdAt: new Date(),
            }).onConflictDoNothing();
            applied++;
          } catch {
            skipped++;
          }
        }
      }
    }

    return { success: true, applied, skipped };
  });

  // ==========================================
  // Admin Routes - Tag Seeding / Update
  // ==========================================

  // Update tags with Danbooru/JoyTag taxonomy (additive - doesn't remove existing)
  // POST /api/tags/admin/tags/update-taxonomy
  fastify.post('/admin/tags/update-taxonomy', { preHandler: adminMiddleware }, async (request, reply) => {
    try {
      const { updateTags } = await import('../db/seed.js');
      const stats = await updateTags();

      // Clear tag cache after update
      cache.delete('tags:all');

      return {
        success: true,
        message: `Added ${stats.newCategories} categories and ${stats.newTags} tags`,
        stats,
      };
    } catch (error) {
      console.error('Failed to update tags:', error);
      return reply.status(500).send({
        error: 'Failed to update tags',
        details: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  // Reseed all tags (WARNING: clears existing tags!)
  // POST /api/tags/admin/tags/reseed
  fastify.post('/admin/tags/reseed', { preHandler: adminMiddleware }, async (request, reply) => {
    const { confirm } = request.body as { confirm?: boolean };

    if (!confirm) {
      return reply.status(400).send({
        error: 'This will DELETE all existing tags and relationships. Send { confirm: true } to proceed.',
      });
    }

    try {
      const { reseedTags } = await import('../db/seed.js');
      await reseedTags();

      // Clear tag cache after reseed
      cache.delete('tags:all');

      return {
        success: true,
        message: 'Tags reseeded successfully with Danbooru/JoyTag taxonomy',
      };
    } catch (error) {
      console.error('Failed to reseed tags:', error);
      return reply.status(500).send({
        error: 'Failed to reseed tags',
        details: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  // Get tag statistics
  // GET /api/tags/admin/tags/stats
  fastify.get('/admin/tags/stats', { preHandler: adminMiddleware }, async () => {
    const [categoryCount] = await db.select({ count: count() }).from(schema.tagCategories);
    const [tagCount] = await db.select({ count: count() }).from(schema.tags);
    const [videoTagCount] = await db.select({ count: count() }).from(schema.videoTags);
    const [publicMediaTagCount] = await db.select({ count: count() }).from(schema.publicMediaTags);

    const categories = await db.select({
      id: schema.tagCategories.id,
      name: schema.tagCategories.name,
    }).from(schema.tagCategories).orderBy(asc(schema.tagCategories.displayOrder));

    const tagsPerCategory = await Promise.all(
      categories.map(async (cat) => {
        const [result] = await db.select({ count: count() })
          .from(schema.tags)
          .where(eq(schema.tags.categoryId, cat.id));
        return { category: cat.name, count: result.count };
      })
    );

    return {
      totalCategories: categoryCount.count,
      totalTags: tagCount.count,
      videoTags: videoTagCount.count,
      publicMediaTags: publicMediaTagCount.count,
      tagsPerCategory,
    };
  });
}
