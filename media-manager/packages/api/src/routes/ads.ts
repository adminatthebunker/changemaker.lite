import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, asc, and, count, gte, lte, sql, inArray } from 'drizzle-orm';
import { adminMiddleware, optionalAuthMiddleware } from '../middleware/auth.js';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { join, extname, resolve, normalize } from 'path';
import { randomUUID } from 'crypto';

// UUID validation regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Helper to validate device ID format
function isValidDeviceId(deviceId: string): boolean {
  return UUID_REGEX.test(deviceId);
}

// Helper to safely resolve image path and validate it's within ADS_DIR
function safeImagePath(adsDir: string, imagePath: string): string | null {
  // Extract filename from the path (handles /ads/filename format)
  const filename = imagePath.replace(/^\/ads\//, '');
  const resolved = resolve(adsDir, normalize(filename));
  // Ensure the resolved path is within ADS_DIR
  if (!resolved.startsWith(resolve(adsDir))) {
    return null;
  }
  return resolved;
}

// Audit log helper
function logAdminAction(action: string, adminUserId: number, details: Record<string, unknown>) {
  console.log(JSON.stringify({
    type: 'ad_audit',
    action,
    adminUserId,
    details,
    timestamp: new Date().toISOString(),
  }));
}

const ADS_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'ads')
  : '/app/data/ads';

// Make account ad variants (pre-defined)
const MAKE_ACCOUNT_VARIANTS = [
  'playlist_promo',
  'chat_promo',
  'stats_promo',
  'download_promo',
  'adfree_promo',
  // Social feature ads
  'watchparty_promo',
  'friends_promo',
  'reactions_promo',
  'quickies_promo',
  'profile_promo',
];

// Helper to ensure ads directory exists
async function ensureAdsDir() {
  try {
    await mkdir(ADS_DIR, { recursive: true });
  } catch (err) {
    // Directory may already exist
  }
}

// Helper to get or create app setting
async function getSetting(key: string, defaultValue: string): Promise<string> {
  const setting = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });
  return setting?.value ?? defaultValue;
}

async function setSetting(key: string, value: string): Promise<void> {
  const existing = await db.query.appSettings.findFirst({
    where: eq(schema.appSettings.key, key),
  });

  if (existing) {
    await db.update(schema.appSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(schema.appSettings.key, key));
  } else {
    await db.insert(schema.appSettings).values({
      key,
      value,
      updatedAt: new Date(),
    });
  }
}

// Helper to seed make_account ads if they don't exist
async function seedMakeAccountAds() {
  for (let i = 0; i < MAKE_ACCOUNT_VARIANTS.length; i++) {
    const variant = MAKE_ACCOUNT_VARIANTS[i];
    const existing = await db.query.ads.findFirst({
      where: and(
        eq(schema.ads.type, 'make_account'),
        eq(schema.ads.variant, variant)
      ),
    });

    if (!existing) {
      await db.insert(schema.ads).values({
        type: 'make_account',
        variant,
        title: variant.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()),
        visibility: 'non_members',
        isActive: true,
        position: i,
        impressionCount: 0,
        clickCount: 0,
        createdAt: new Date(),
      });
    }
  }
}

export async function adsRoutes(fastify: FastifyInstance) {
  // Ensure ads directory exists on startup
  await ensureAdsDir();

  // Seed make_account ads
  await seedMakeAccountAds();

  // ==========================================
  // Admin Routes (protected)
  // ==========================================

  // Get ad settings
  fastify.get('/admin/ads/settings', { preHandler: adminMiddleware }, async () => {
    const [enabled, frequency, makeAccountEnabled] = await Promise.all([
      getSetting('ads_enabled', 'true'),
      getSetting('ads_frequency', '4'),
      getSetting('ads_make_account_enabled', 'true'),
    ]);

    return {
      enabled: enabled === 'true',
      frequency: parseInt(frequency),
      makeAccountEnabled: makeAccountEnabled === 'true',
    };
  });

  // Update ad settings
  fastify.put('/admin/ads/settings', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      enabled?: boolean;
      frequency?: number;
      makeAccountEnabled?: boolean;
    };

    if (body.enabled !== undefined) {
      await setSetting('ads_enabled', body.enabled ? 'true' : 'false');
    }
    if (body.frequency !== undefined) {
      const freq = Math.max(3, Math.min(10, body.frequency));
      await setSetting('ads_frequency', freq.toString());
    }
    if (body.makeAccountEnabled !== undefined) {
      await setSetting('ads_make_account_enabled', body.makeAccountEnabled ? 'true' : 'false');
    }

    // Audit log
    logAdminAction('update_ad_settings', request.user!.userId, {
      enabled: body.enabled,
      frequency: body.frequency,
      makeAccountEnabled: body.makeAccountEnabled,
    });

    return { success: true };
  });

  // List all ads
  fastify.get('/admin/ads', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      type?: 'make_account' | 'custom';
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];
    if (query.type) {
      conditions.push(eq(schema.ads.type, query.type));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [ads, [{ total }]] = await Promise.all([
      db.select()
        .from(schema.ads)
        .where(where)
        .orderBy(asc(schema.ads.position), desc(schema.ads.createdAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() })
        .from(schema.ads)
        .where(where),
    ]);

    return { data: ads, total, limit, offset };
  });

  // Get single ad with detailed stats
  fastify.get('/admin/ads/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    // Get detailed analytics
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);

    const [
      [{ impressionsToday }],
      [{ impressionsWeek }],
      [{ clicksToday }],
      [{ clicksWeek }],
    ] = await Promise.all([
      db.select({ impressionsToday: count() })
        .from(schema.adImpressions)
        .where(and(
          eq(schema.adImpressions.adId, adId),
          gte(schema.adImpressions.createdAt, todayStart)
        )),
      db.select({ impressionsWeek: count() })
        .from(schema.adImpressions)
        .where(and(
          eq(schema.adImpressions.adId, adId),
          gte(schema.adImpressions.createdAt, weekStart)
        )),
      db.select({ clicksToday: count() })
        .from(schema.adClicks)
        .where(and(
          eq(schema.adClicks.adId, adId),
          gte(schema.adClicks.createdAt, todayStart)
        )),
      db.select({ clicksWeek: count() })
        .from(schema.adClicks)
        .where(and(
          eq(schema.adClicks.adId, adId),
          gte(schema.adClicks.createdAt, weekStart)
        )),
    ]);

    return {
      ...ad,
      analytics: {
        impressionsToday,
        impressionsWeek,
        clicksToday,
        clicksWeek,
        ctrToday: impressionsToday > 0 ? (clicksToday / impressionsToday * 100).toFixed(2) : '0.00',
        ctrWeek: impressionsWeek > 0 ? (clicksWeek / impressionsWeek * 100).toFixed(2) : '0.00',
      },
    };
  });

  // Create custom ad (multipart form)
  fastify.post('/admin/ads', { preHandler: adminMiddleware }, async (request, reply) => {
    const contentType = request.headers['content-type'] || '';

    // Check if it's multipart form data
    if (!contentType.includes('multipart/form-data')) {
      return reply.status(400).send({ error: 'Content-Type must be multipart/form-data' });
    }

    try {
      const parts = request.parts();
      let title = '';
      let linkUrl = '';
      let visibility: 'everyone' | 'members_only' | 'non_members' = 'everyone';
      let isActive = true;
      let imageBuffer: Buffer | null = null;
      let imageExt = '';

      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'image') {
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) {
            chunks.push(chunk);
          }
          imageBuffer = Buffer.concat(chunks);
          imageExt = extname(part.filename || '.jpg').toLowerCase();

          // Validate extension
          const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
          if (!allowedExts.includes(imageExt)) {
            return reply.status(400).send({ error: 'Invalid image format. Allowed: jpg, png, gif, webp' });
          }
        } else if (part.type === 'field') {
          switch (part.fieldname) {
            case 'title':
              title = part.value as string;
              break;
            case 'linkUrl':
              linkUrl = part.value as string;
              break;
            case 'visibility':
              const v = part.value as string;
              if (['everyone', 'members_only', 'non_members'].includes(v)) {
                visibility = v as typeof visibility;
              }
              break;
            case 'isActive':
              isActive = part.value === 'true';
              break;
          }
        }
      }

      if (!imageBuffer) {
        return reply.status(400).send({ error: 'Image is required' });
      }

      if (!title || title.trim().length === 0) {
        return reply.status(400).send({ error: 'Title is required' });
      }

      // Validate linkUrl if provided
      if (linkUrl && !linkUrl.startsWith('http://') && !linkUrl.startsWith('https://')) {
        return reply.status(400).send({ error: 'Link URL must start with http:// or https://' });
      }

      // Get next position
      const maxPosition = await db
        .select({ max: sql<number>`coalesce(max(${schema.ads.position}), -1)` })
        .from(schema.ads)
        .where(eq(schema.ads.type, 'custom'));

      // Insert ad first to get ID
      const [inserted] = await db.insert(schema.ads).values({
        type: 'custom',
        title: title.trim(),
        linkUrl: linkUrl || null,
        visibility,
        isActive,
        position: (maxPosition[0]?.max || -1) + 1,
        impressionCount: 0,
        clickCount: 0,
        createdAt: new Date(),
      }).returning();

      // Save image with ad ID in filename
      const imageFilename = `ad_${inserted.id}_${Date.now()}${imageExt}`;
      const imagePath = join(ADS_DIR, imageFilename);
      await writeFile(imagePath, imageBuffer);

      // Update ad with image path
      await db.update(schema.ads)
        .set({ imagePath: `/ads/${imageFilename}` })
        .where(eq(schema.ads.id, inserted.id));

      // Audit log
      logAdminAction('create_ad', request.user!.userId, {
        adId: inserted.id,
        title: title.trim(),
        visibility,
        isActive,
      });

      return {
        success: true,
        ad: {
          ...inserted,
          imagePath: `/ads/${imageFilename}`,
        },
      };
    } catch (err) {
      console.error('Error creating ad:', err);
      return reply.status(500).send({ error: 'Failed to create ad' });
    }
  });

  // Update ad
  fastify.put('/admin/ads/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    const contentType = request.headers['content-type'] || '';

    if (contentType.includes('multipart/form-data')) {
      // Handle multipart update with possible new image
      try {
        const parts = request.parts();
        const updates: Partial<typeof schema.ads.$inferInsert> = {
          updatedAt: new Date(),
        };
        let newImageBuffer: Buffer | null = null;
        let newImageExt = '';

        for await (const part of parts) {
          if (part.type === 'file' && part.fieldname === 'image') {
            const chunks: Buffer[] = [];
            for await (const chunk of part.file) {
              chunks.push(chunk);
            }
            newImageBuffer = Buffer.concat(chunks);
            newImageExt = extname(part.filename || '.jpg').toLowerCase();

            const allowedExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
            if (!allowedExts.includes(newImageExt)) {
              return reply.status(400).send({ error: 'Invalid image format' });
            }
          } else if (part.type === 'field') {
            switch (part.fieldname) {
              case 'title':
                updates.title = (part.value as string).trim();
                break;
              case 'linkUrl':
                updates.linkUrl = part.value as string || null;
                break;
              case 'visibility':
                const v = part.value as string;
                if (['everyone', 'members_only', 'non_members'].includes(v)) {
                  updates.visibility = v as 'everyone' | 'members_only' | 'non_members';
                }
                break;
              case 'isActive':
                updates.isActive = part.value === 'true';
                break;
            }
          }
        }

        // If new image provided, save it and delete old one
        if (newImageBuffer) {
          const imageFilename = `ad_${adId}_${Date.now()}${newImageExt}`;
          const imagePath = join(ADS_DIR, imageFilename);
          await writeFile(imagePath, newImageBuffer);
          updates.imagePath = `/ads/${imageFilename}`;

          // Delete old image (with path traversal protection)
          if (ad.imagePath) {
            const safeOldPath = safeImagePath(ADS_DIR, ad.imagePath);
            if (safeOldPath) {
              try {
                await unlink(safeOldPath);
              } catch {
                // Old file may not exist
              }
            }
          }
        }

        await db.update(schema.ads)
          .set(updates)
          .where(eq(schema.ads.id, adId));

        const updated = await db.query.ads.findFirst({
          where: eq(schema.ads.id, adId),
        });

        // Audit log
        logAdminAction('update_ad', request.user!.userId, {
          adId,
          updates: Object.keys(updates).filter(k => k !== 'updatedAt'),
          imageChanged: !!newImageBuffer,
        });

        return { success: true, ad: updated };
      } catch (err) {
        console.error('Error updating ad:', err);
        return reply.status(500).send({ error: 'Failed to update ad' });
      }
    } else {
      // Handle JSON update (no image change)
      const body = request.body as {
        title?: string;
        linkUrl?: string;
        visibility?: 'everyone' | 'members_only' | 'non_members';
        isActive?: boolean;
      };

      const updates: Partial<typeof schema.ads.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (body.title !== undefined) updates.title = body.title.trim();
      if (body.linkUrl !== undefined) updates.linkUrl = body.linkUrl || null;
      if (body.visibility !== undefined) updates.visibility = body.visibility;
      if (body.isActive !== undefined) updates.isActive = body.isActive;

      await db.update(schema.ads)
        .set(updates)
        .where(eq(schema.ads.id, adId));

      const updated = await db.query.ads.findFirst({
        where: eq(schema.ads.id, adId),
      });

      // Audit log
      logAdminAction('update_ad', request.user!.userId, {
        adId,
        updates: Object.keys(updates).filter(k => k !== 'updatedAt'),
        imageChanged: false,
      });

      return { success: true, ad: updated };
    }
  });

  // Toggle ad active status
  fastify.post('/admin/ads/:id/toggle', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    await db.update(schema.ads)
      .set({
        isActive: !ad.isActive,
        updatedAt: new Date(),
      })
      .where(eq(schema.ads.id, adId));

    // Audit log
    logAdminAction('toggle_ad', request.user!.userId, {
      adId,
      newState: !ad.isActive,
    });

    return { success: true, isActive: !ad.isActive };
  });

  // Delete ad
  fastify.delete('/admin/ads/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    // Don't allow deleting make_account ads
    if (ad.type === 'make_account') {
      return reply.status(400).send({ error: 'Cannot delete built-in Make Account ads. You can disable them instead.' });
    }

    // Delete image file if exists (with path traversal protection)
    if (ad.imagePath) {
      const safeDelPath = safeImagePath(ADS_DIR, ad.imagePath);
      if (safeDelPath) {
        try {
          await unlink(safeDelPath);
        } catch {
          // File may not exist
        }
      }
    }

    // Delete from database (cascades to impressions and clicks)
    await db.delete(schema.ads)
      .where(eq(schema.ads.id, adId));

    // Audit log
    logAdminAction('delete_ad', request.user!.userId, {
      adId,
      adType: ad.type,
      adTitle: ad.title,
    });

    return { success: true };
  });

  // Reorder ads
  fastify.put('/admin/ads/reorder', { preHandler: adminMiddleware }, async (request, reply) => {
    const { items } = request.body as { items: { id: number; position: number }[] };

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array required' });
    }

    for (const item of items) {
      if (typeof item.id !== 'number' || typeof item.position !== 'number') {
        continue;
      }
      await db.update(schema.ads)
        .set({ position: item.position })
        .where(eq(schema.ads.id, item.id));
    }

    return { success: true, updated: items.length };
  });

  // Get overall analytics
  fastify.get('/admin/ads/analytics', { preHandler: adminMiddleware }, async () => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    const monthStart = new Date(todayStart);
    monthStart.setDate(monthStart.getDate() - 30);

    const [
      [{ impressionsToday }],
      [{ impressionsWeek }],
      [{ impressionsMonth }],
      [{ clicksToday }],
      [{ clicksWeek }],
      [{ clicksMonth }],
      [{ totalAds }],
      [{ activeAds }],
    ] = await Promise.all([
      db.select({ impressionsToday: count() })
        .from(schema.adImpressions)
        .where(gte(schema.adImpressions.createdAt, todayStart)),
      db.select({ impressionsWeek: count() })
        .from(schema.adImpressions)
        .where(gte(schema.adImpressions.createdAt, weekStart)),
      db.select({ impressionsMonth: count() })
        .from(schema.adImpressions)
        .where(gte(schema.adImpressions.createdAt, monthStart)),
      db.select({ clicksToday: count() })
        .from(schema.adClicks)
        .where(gte(schema.adClicks.createdAt, todayStart)),
      db.select({ clicksWeek: count() })
        .from(schema.adClicks)
        .where(gte(schema.adClicks.createdAt, weekStart)),
      db.select({ clicksMonth: count() })
        .from(schema.adClicks)
        .where(gte(schema.adClicks.createdAt, monthStart)),
      db.select({ totalAds: count() }).from(schema.ads),
      db.select({ activeAds: count() })
        .from(schema.ads)
        .where(eq(schema.ads.isActive, true)),
    ]);

    return {
      impressions: {
        today: impressionsToday,
        week: impressionsWeek,
        month: impressionsMonth,
      },
      clicks: {
        today: clicksToday,
        week: clicksWeek,
        month: clicksMonth,
      },
      ctr: {
        today: impressionsToday > 0 ? (clicksToday / impressionsToday * 100).toFixed(2) : '0.00',
        week: impressionsWeek > 0 ? (clicksWeek / impressionsWeek * 100).toFixed(2) : '0.00',
        month: impressionsMonth > 0 ? (clicksMonth / impressionsMonth * 100).toFixed(2) : '0.00',
      },
      ads: {
        total: totalAds,
        active: activeAds,
      },
    };
  });

  // ==========================================
  // Public Routes
  // ==========================================

  // Get ads for display
  fastify.get('/public/ads', { preHandler: optionalAuthMiddleware }, async (request) => {
    const user = request.user;
    const isLoggedIn = !!user;
    const isApproved = user?.status === 'approved';

    // Check if ads are enabled
    const adsEnabled = await getSetting('ads_enabled', 'true');
    if (adsEnabled !== 'true') {
      return { data: [], settings: { enabled: false, frequency: 4 } };
    }

    // Check if make_account ads are enabled
    const makeAccountEnabled = await getSetting('ads_make_account_enabled', 'true');
    const frequency = parseInt(await getSetting('ads_frequency', '4'));

    // Build visibility conditions based on user status
    const visibilityConditions = [];
    visibilityConditions.push(eq(schema.ads.visibility, 'everyone'));

    if (isLoggedIn && isApproved) {
      // Members see 'everyone' and 'members_only' ads
      visibilityConditions.push(eq(schema.ads.visibility, 'members_only'));
    } else {
      // Non-members see 'everyone' and 'non_members' ads
      visibilityConditions.push(eq(schema.ads.visibility, 'non_members'));
    }

    // Build type conditions
    const typeConditions = [];
    typeConditions.push(eq(schema.ads.type, 'custom'));
    if (makeAccountEnabled === 'true' && !isLoggedIn) {
      // Only show make_account ads to non-logged-in users
      typeConditions.push(eq(schema.ads.type, 'make_account'));
    }

    // Query active ads
    const ads = await db.select({
      id: schema.ads.id,
      type: schema.ads.type,
      variant: schema.ads.variant,
      imagePath: schema.ads.imagePath,
      linkUrl: schema.ads.linkUrl,
      title: schema.ads.title,
    })
      .from(schema.ads)
      .where(and(
        eq(schema.ads.isActive, true),
        sql`(${schema.ads.type} = 'custom' ${makeAccountEnabled === 'true' && !isLoggedIn ? sql`OR ${schema.ads.type} = 'make_account'` : sql``})`,
        sql`(${schema.ads.visibility} = 'everyone' ${isLoggedIn && isApproved ? sql`OR ${schema.ads.visibility} = 'members_only'` : sql`OR ${schema.ads.visibility} = 'non_members'`})`
      ))
      .orderBy(asc(schema.ads.position));

    return {
      data: ads,
      settings: {
        enabled: true,
        frequency,
      },
    };
  });

  // Record impression
  fastify.post('/public/ads/:id/impression', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);
    const deviceId = request.headers['x-device-id'] as string;
    const userId = request.user?.userId || null;

    if (!deviceId) {
      return reply.status(400).send({ error: 'Device ID required' });
    }

    // Validate device ID format
    if (!isValidDeviceId(deviceId)) {
      return reply.status(400).send({ error: 'Invalid device ID format' });
    }

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    // Check for recent impression from this session (deduplication - 1 hour)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentImpression = await db.query.adImpressions.findFirst({
      where: and(
        eq(schema.adImpressions.adId, adId),
        eq(schema.adImpressions.sessionId, deviceId),
        gte(schema.adImpressions.createdAt, oneHourAgo)
      ),
    });

    if (recentImpression) {
      // Already recorded recently
      return { success: true, deduplicated: true };
    }

    // Record impression
    await db.insert(schema.adImpressions).values({
      adId,
      sessionId: deviceId,
      userId,
      createdAt: new Date(),
    });

    // Update denormalized counter
    await db.update(schema.ads)
      .set({ impressionCount: (ad.impressionCount || 0) + 1 })
      .where(eq(schema.ads.id, adId));

    return { success: true };
  });

  // Record click
  fastify.post('/public/ads/:id/click', { preHandler: optionalAuthMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adId = parseInt(id);
    const deviceId = request.headers['x-device-id'] as string;
    const userId = request.user?.userId || null;

    if (!deviceId) {
      return reply.status(400).send({ error: 'Device ID required' });
    }

    // Validate device ID format
    if (!isValidDeviceId(deviceId)) {
      return reply.status(400).send({ error: 'Invalid device ID format' });
    }

    const ad = await db.query.ads.findFirst({
      where: eq(schema.ads.id, adId),
    });

    if (!ad) {
      return reply.status(404).send({ error: 'Ad not found' });
    }

    // Rate limiting: check for recent click from this session (100ms cooldown to prevent fraud)
    const recentTime = new Date(Date.now() - 100);
    const recentClick = await db.query.adClicks.findFirst({
      where: and(
        eq(schema.adClicks.adId, adId),
        eq(schema.adClicks.sessionId, deviceId),
        gte(schema.adClicks.createdAt, recentTime)
      ),
    });

    if (recentClick) {
      // Too many clicks too fast - rate limited
      return reply.status(429).send({ error: 'Too many requests' });
    }

    // Record click
    await db.insert(schema.adClicks).values({
      adId,
      sessionId: deviceId,
      userId,
      createdAt: new Date(),
    });

    // Update denormalized counter
    await db.update(schema.ads)
      .set({ clickCount: (ad.clickCount || 0) + 1 })
      .where(eq(schema.ads.id, adId));

    return { success: true };
  });
}
