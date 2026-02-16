import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, asc, and, count, like, inArray, sql, gt, or, isNull, isNotNull } from 'drizzle-orm';
import { adminMiddleware } from '../middleware/auth.js';
import { isSmtpConfigured, hashPassword } from '../services/auth.js';
import { sendAdminPasswordResetEmail } from '../services/email.js';
import { createPasswordResetToken } from '../services/tokens.js';
import { queueSafetyCheck, checkOllamaHealth } from '../services/contentSafety.js';
import { getVideoMetadata, generateThumbnail, getVideoDurationOnly } from '../services/ffprobe.js';
import {
  getModerationSettings,
  updateModerationSettings,
  getWordsForLevel,
  addCustomWord,
  removeCustomWord,
  type ModerationSettings,
} from '../services/moderationSettings.js';
import {
  getAutoScanSettings,
  updateAutoScanSettings,
  getAutoPublicScanSettings,
  updateAutoPublicScanSettings,
} from '../services/autoScanScheduler.js';
import {
  getWatcherStatus,
  updateWatcherSettings,
  isWatcherEnabled,
} from '../services/fileWatcher.js';
import { createReadStream, createWriteStream, existsSync, readdirSync, statSync } from 'fs';
import { unlink, stat, copyFile, rename, mkdir, rm, chmod } from 'fs/promises';
import { join, basename, resolve, sep } from 'path';
import { pipeline } from 'stream/promises';
import { executeJob } from './jobs.js';
import { autoTagPublicMediaWithPerformers } from './faces.js';
import { getClipFormalTags, matchTagsToFormalTaxonomy } from '../services/clipTagMapper.js';
import { performOrganizePublish } from '../services/organizePublisher.js';
import {
  DESCRIPTION_STAGE_PROMPT,
  TAGGING_STAGE_PROMPT,
  CLASSIFICATION_STAGE_PROMPT,
  JOYCAPTION_DESCRIPTION_PROMPT,
} from '../services/digest/defaultPrompts.js';
import { SYNTHESIS_STAGE_TEMPLATE } from '@media-manager/shared';
import { notifyUploadApproved, notifyUploadRejected } from '../services/notification.js';
import { invalidateGeoBlockingCache } from '../services/geoBlocking.js';
import { GEO_BLOCKING_MODES } from '../db/schema.js';
import { getOrCreatePerformerFromFilename } from '../services/performerNameLinker.js';
import { updatePerformerCentroid } from '../services/performerCentroidManager.js';
import {
  getJoyTagSeedStatus,
  seedAllJoyTags,
  previewJoyTagCategorization,
} from '../services/joytagSeeder.js';

// Escape SQL LIKE special characters to prevent wildcard injection
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

const VIDEOS_PATH = process.env.VIDEOS_PATH || '/media/videos';
const PLAYBACK_PATH = process.env.PLAYBACK_PATH || '/media/playback';
const COMPILATIONS_PATH = process.env.COMPILATIONS_PATH || '/media/compilations';
const CURATED_PATH = process.env.PUBLIC_DIR || '/media/public/curated';
const QUICKIES_PATH = process.env.QUICKIES_PATH || '/media/quickies';
const INBOX_PATH = process.env.INBOX_PATH || '/media/local/inbox';
const THUMBNAILS_DIR = process.env.DATA_DIR
  ? join(process.env.DATA_DIR, 'thumbnails')
  : '/app/data/thumbnails';

// Map category to destination path
const CATEGORY_PATHS: Record<string, string> = {
  videos: VIDEOS_PATH,
  playback: PLAYBACK_PATH,
  compilations: COMPILATIONS_PATH,
  curated: CURATED_PATH,
  quickies: QUICKIES_PATH,
};

export async function adminRoutes(fastify: FastifyInstance) {
  // Apply admin middleware to all routes
  fastify.addHook('preHandler', adminMiddleware);

  // ==========================================
  // App Settings
  // ==========================================

  // Get auto-approve setting
  fastify.get('/settings/auto-approve', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_approve_verified_users'),
    });

    return {
      enabled: setting?.value === 'true',
    };
  });

  // Update auto-approve setting (uses upsert for efficiency)
  fastify.put('/settings/auto-approve', async (request, reply) => {
    const { enabled } = request.body as { enabled: boolean };
    const value = enabled ? 'true' : 'false';

    await db.insert(schema.appSettings)
      .values({
        key: 'auto_approve_verified_users',
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value,
          updatedAt: new Date(),
        },
      });

    return { success: true, enabled };
  });

  // Get auto-digest setting
  fastify.get('/settings/auto-digest', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_digest_enabled'),
    });

    return {
      enabled: setting?.value === 'true',
    };
  });

  // Update auto-digest setting (uses upsert for efficiency)
  fastify.put('/settings/auto-digest', async (request, reply) => {
    const { enabled } = request.body as { enabled: boolean };
    const value = enabled ? 'true' : 'false';

    await db.insert(schema.appSettings)
      .values({
        key: 'auto_digest_enabled',
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value,
          updatedAt: new Date(),
        },
      });

    return { success: true, enabled };
  });

  // Get auto-clip setting
  fastify.get('/settings/auto-clip', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_clip_enabled'),
    });

    return {
      enabled: setting?.value === 'true',
    };
  });

  // Update auto-clip setting (uses upsert for efficiency)
  fastify.put('/settings/auto-clip', async (request, reply) => {
    const { enabled } = request.body as { enabled: boolean };
    const value = enabled ? 'true' : 'false';

    await db.insert(schema.appSettings)
      .values({
        key: 'auto_clip_enabled',
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value,
          updatedAt: new Date(),
        },
      });

    return { success: true, enabled };
  });

  // Get auto-abstract setting (generates clip sequence after digest)
  fastify.get('/settings/auto-abstract', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_abstract_enabled'),
    });

    return {
      enabled: setting?.value === 'true',
    };
  });

  // Update auto-abstract setting (uses upsert for efficiency)
  fastify.put('/settings/auto-abstract', async (request, reply) => {
    const { enabled } = request.body as { enabled: boolean };
    const value = enabled ? 'true' : 'false';

    await db.insert(schema.appSettings)
      .values({
        key: 'auto_abstract_enabled',
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value,
          updatedAt: new Date(),
        },
      });

    return { success: true, enabled };
  });

  // Get auto-organize setting
  fastify.get('/settings/auto-organize', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_organize_enabled'),
    });

    return {
      enabled: setting?.value === 'true',
    };
  });

  // Update auto-organize setting (uses upsert for efficiency)
  fastify.put('/settings/auto-organize', async (request, reply) => {
    const { enabled } = request.body as { enabled: boolean };
    const value = enabled ? 'true' : 'false';

    await db.insert(schema.appSettings)
      .values({
        key: 'auto_organize_enabled',
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value,
          updatedAt: new Date(),
        },
      });

    return { success: true, enabled };
  });

  // Get age verification mode setting
  fastify.get('/settings/age-verification', async (request, reply) => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'age_verification_mode'),
    });

    return {
      mode: (setting?.value as 'none' | 'challenge' | 'verified') || 'none',
    };
  });

  // Update age verification mode setting (uses upsert for efficiency)
  fastify.put('/settings/age-verification', async (request, reply) => {
    const { mode } = request.body as { mode: 'none' | 'challenge' | 'verified' };

    // Validate mode
    if (!['none', 'challenge', 'verified'].includes(mode)) {
      return reply.status(400).send({ error: 'Invalid mode. Must be: none, challenge, or verified' });
    }

    await db.insert(schema.appSettings)
      .values({
        key: 'age_verification_mode',
        value: mode,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value: mode,
          updatedAt: new Date(),
        },
      });

    return { success: true, mode };
  });

  // Get auto-scan settings
  fastify.get('/settings/auto-scan', async (request, reply) => {
    const settings = await getAutoScanSettings();
    return settings;
  });

  // Update auto-scan settings
  fastify.put('/settings/auto-scan', async (request, reply) => {
    const { enabled, time } = request.body as { enabled?: boolean; time?: string };

    // Validate time format (HH:MM 24-hour)
    if (time !== undefined && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
      return reply.status(400).send({ error: 'Invalid time format. Use HH:MM (24-hour)' });
    }

    const settings = await updateAutoScanSettings({ enabled, time });
    return settings;
  });

  // Get auto-public-scan settings
  fastify.get('/settings/auto-public-scan', async (request, reply) => {
    const settings = await getAutoPublicScanSettings();
    return settings;
  });

  // Update auto-public-scan settings
  fastify.put('/settings/auto-public-scan', async (request, reply) => {
    const { enabled, time } = request.body as { enabled?: boolean; time?: string };

    // Validate time format (HH:MM 24-hour)
    if (time !== undefined && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
      return reply.status(400).send({ error: 'Invalid time format. Use HH:MM (24-hour)' });
    }

    const settings = await updateAutoPublicScanSettings({ enabled, time });
    return settings;
  });

  // Get upload size limit (in MB)
  fastify.get('/settings/upload-size-limit', async () => {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'upload_size_limit_mb'),
    });
    return { limitMB: setting ? parseInt(setting.value) : 5120 };
  });

  // Update upload size limit (in MB)
  fastify.put('/settings/upload-size-limit', async (request, reply) => {
    const { limitMB } = request.body as { limitMB: number };
    if (!limitMB || limitMB < 100 || limitMB > 10240) {
      return reply.status(400).send({ error: 'Limit must be between 100 MB and 10240 MB (10 GB)' });
    }

    await db.insert(schema.appSettings)
      .values({ key: 'upload_size_limit_mb', value: String(limitMB), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: { value: String(limitMB), updatedAt: new Date() },
      });

    return { success: true, limitMB };
  });

  // ==========================================
  // File Watcher Settings (Real-time inbox monitoring)
  // ==========================================

  // Get file watcher status
  fastify.get('/file-watcher/status', async () => {
    const status = getWatcherStatus();
    const enabled = await isWatcherEnabled();
    return { ...status, enabled };
  });

  // Update file watcher settings
  fastify.put('/file-watcher/settings', async (request, reply) => {
    const { enabled, debounceMs } = request.body as { enabled?: boolean; debounceMs?: number };

    // Validate debounceMs
    if (debounceMs !== undefined && (debounceMs < 500 || debounceMs > 30000)) {
      return reply.status(400).send({ error: 'debounceMs must be between 500 and 30000' });
    }

    await updateWatcherSettings({ enabled, debounceMs });
    const status = getWatcherStatus();
    const isEnabled = await isWatcherEnabled();
    return { ...status, enabled: isEnabled };
  });

  // ==========================================
  // Geo-Blocking Settings
  // ==========================================

  // Get geo-blocking configuration (mode and all rules)
  fastify.get('/geo-blocking', async (request, reply) => {
    const modeSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'geo_blocking_mode'),
    });
    const rules = await db.select().from(schema.geoBlockingRules).orderBy(asc(schema.geoBlockingRules.country));

    return {
      mode: modeSetting?.value || 'disabled',
      rules,
    };
  });

  // Update geo-blocking mode
  fastify.put('/geo-blocking/mode', async (request, reply) => {
    const { mode } = request.body as { mode: string };

    if (!GEO_BLOCKING_MODES.includes(mode as typeof GEO_BLOCKING_MODES[number])) {
      return reply.status(400).send({ error: 'Invalid mode. Must be: disabled, blocklist, or allowlist' });
    }

    await db.insert(schema.appSettings)
      .values({
        key: 'geo_blocking_mode',
        value: mode,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          value: mode,
          updatedAt: new Date(),
        },
      });

    invalidateGeoBlockingCache();
    return { success: true, mode };
  });

  // Add a geo-blocking rule
  fastify.post('/geo-blocking/rules', async (request, reply) => {
    const { country, countryName, region, city, note } = request.body as {
      country: string;
      countryName?: string;
      region?: string;
      city?: string;
      note?: string;
    };

    if (!country || country.length !== 2) {
      return reply.status(400).send({ error: 'Country must be a 2-letter ISO code' });
    }

    try {
      const [rule] = await db.insert(schema.geoBlockingRules)
        .values({
          country: country.toUpperCase(),
          countryName: countryName || null,
          region: region || null,
          city: city || null,
          note: note || null,
          createdBy: request.user?.userId,
        })
        .returning();

      invalidateGeoBlockingCache();
      return rule;
    } catch (error: unknown) {
      // Handle unique constraint violation
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        return reply.status(409).send({ error: 'This rule already exists' });
      }
      throw error;
    }
  });

  // Delete a geo-blocking rule
  fastify.delete('/geo-blocking/rules/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const ruleId = parseInt(id, 10);

    if (isNaN(ruleId)) {
      return reply.status(400).send({ error: 'Invalid rule ID' });
    }

    const result = await db.delete(schema.geoBlockingRules)
      .where(eq(schema.geoBlockingRules.id, ruleId))
      .returning();

    if (result.length === 0) {
      return reply.status(404).send({ error: 'Rule not found' });
    }

    invalidateGeoBlockingCache();
    return { success: true };
  });

  // Get unique regions from sessions for a country (for geo-blocking dropdown)
  fastify.get('/geo-blocking/regions', async (request, reply) => {
    const { country } = request.query as { country?: string };

    if (!country) {
      return reply.status(400).send({ error: 'Country code is required' });
    }

    const regions = await db
      .selectDistinct({ region: schema.sessions.region })
      .from(schema.sessions)
      .where(
        and(
          eq(schema.sessions.country, country),
          isNotNull(schema.sessions.region)
        )
      )
      .orderBy(asc(schema.sessions.region));

    return regions
      .filter(r => r.region)
      .map(r => ({ code: r.region }));
  });

  // Get unique cities from sessions for a country/region (for geo-blocking dropdown)
  fastify.get('/geo-blocking/cities', async (request, reply) => {
    const { country, region } = request.query as { country?: string; region?: string };

    if (!country) {
      return reply.status(400).send({ error: 'Country code is required' });
    }

    const conditions = [
      eq(schema.sessions.country, country),
      isNotNull(schema.sessions.city)
    ];

    if (region) {
      conditions.push(eq(schema.sessions.region, region));
    }

    const cities = await db
      .selectDistinct({ city: schema.sessions.city })
      .from(schema.sessions)
      .where(and(...conditions))
      .orderBy(asc(schema.sessions.city));

    return cities
      .filter(c => c.city)
      .map(c => ({ name: c.city }));
  });

  // Get default prompts for digest analysis
  // Returns the actual prompts from defaultPrompts.ts so frontend displays what API uses
  fastify.get('/prompts/defaults', async (request, reply) => {
    return {
      descriptionStage: DESCRIPTION_STAGE_PROMPT,
      taggingStage: TAGGING_STAGE_PROMPT,
      classificationStage: CLASSIFICATION_STAGE_PROMPT,
      synthesisTemplate: SYNTHESIS_STAGE_TEMPLATE,
      joycaptionDescription: JOYCAPTION_DESCRIPTION_PROMPT,
    };
  });

  // ==========================================
  // User Management
  // ==========================================

  // List users
  fastify.get('/users', async (request, reply) => {
    const query = request.query as {
      status?: 'pending' | 'approved' | 'banned';
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];
    if (query.status) {
      conditions.push(eq(schema.users.status, query.status));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [users, [{ total }]] = await Promise.all([
      db.select({
        id: schema.users.id,
        username: schema.users.username,
        email: schema.users.email,
        role: schema.users.role,
        status: schema.users.status,
        emailVerified: schema.users.emailVerified,
        createdAt: schema.users.createdAt,
        approvedAt: schema.users.approvedAt,
        lastLoginAt: schema.users.lastLoginAt,
        // Trusted user fields
        isTrusted: schema.users.isTrusted,
        maxUploadDurationSeconds: schema.users.maxUploadDurationSeconds,
        autoAcceptUploads: schema.users.autoAcceptUploads,
        trustedAt: schema.users.trustedAt,
        // Moderation tracking
        lastModerationAction: schema.users.lastModerationAction,
      })
        .from(schema.users)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(desc(schema.users.createdAt)),
      db.select({ total: count() })
        .from(schema.users)
        .where(where),
    ]);

    return { data: users, total, limit, offset };
  });

  // Create user (admin)
  fastify.post('/users', async (request, reply) => {
    const { username, email, password, role, autoApprove } = request.body as {
      username: string;
      email: string;
      password: string;
      role?: 'admin' | 'user';
      autoApprove?: boolean;
    };

    // Validation
    if (!username || username.length < 3 || username.length > 30) {
      return reply.status(400).send({ error: 'Username must be 3-30 characters' });
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      return reply.status(400).send({ error: 'Username can only contain letters, numbers, underscores, and hyphens' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.status(400).send({ error: 'Valid email required' });
    }
    if (!password || password.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters' });
    }

    // Check for existing user
    const existingUser = await db.query.users.findFirst({
      where: or(
        eq(schema.users.email, email.toLowerCase()),
        eq(schema.users.username, username)
      ),
    });

    if (existingUser) {
      if (existingUser.email === email.toLowerCase()) {
        return reply.status(400).send({ error: 'Email already in use' });
      }
      return reply.status(400).send({ error: 'Username already taken' });
    }

    const passwordHash = await hashPassword(password);

    const [user] = await db.insert(schema.users).values({
      username,
      email: email.toLowerCase(),
      passwordHash,
      role: role || 'user',
      status: autoApprove ? 'approved' : 'pending',
      emailVerified: true, // Admin-created users are considered verified
      approvedAt: autoApprove ? new Date() : null,
      approvedBy: autoApprove ? request.user!.userId : null,
    }).returning({ id: schema.users.id });

    return { success: true, userId: user.id };
  });

  // Approve user
  fastify.post('/users/:id/approve', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    await db.update(schema.users)
      .set({
        status: 'approved',
        approvedAt: new Date(),
        approvedBy: request.user!.userId,
      })
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // Ban user
  fastify.post('/users/:id/ban', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Prevent banning yourself
    if (user.id === request.user!.userId) {
      return reply.status(400).send({ error: 'Cannot ban yourself' });
    }

    await db.update(schema.users)
      .set({ status: 'banned' })
      .where(eq(schema.users.id, parseInt(id)));

    // Revoke all tokens
    await db.delete(schema.authTokens)
      .where(eq(schema.authTokens.userId, parseInt(id)));

    return { success: true };
  });

  // Unban user
  fastify.post('/users/:id/unban', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.update(schema.users)
      .set({ status: 'approved' })
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // Delete user
  fastify.delete('/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    // Prevent deleting yourself
    if (parseInt(id) === request.user!.userId) {
      return reply.status(400).send({ error: 'Cannot delete yourself' });
    }

    await db.delete(schema.users)
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // Admin trigger password reset for user
  fastify.post('/users/:id/reset-password', async (request, reply) => {
    const { id } = request.params as { id: string };

    if (!isSmtpConfigured()) {
      return reply.status(503).send({ error: 'Email service not configured' });
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const token = await createPasswordResetToken(user.id);
    const sent = await sendAdminPasswordResetEmail(user.email, user.username, token);

    if (!sent) {
      return reply.status(500).send({ error: 'Failed to send email' });
    }

    return { success: true, message: 'Password reset email sent to user' };
  });

  // Manually verify user email (admin override)
  fastify.post('/users/:id/verify-email', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    await db.update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // ==========================================
  // Trusted User Management
  // ==========================================

  // Grant trusted status to user
  fastify.post('/users/:id/trust', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      maxUploadDurationSeconds?: number;
      autoAcceptUploads?: boolean;
    } | undefined;

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    if (user.status !== 'approved') {
      return reply.status(400).send({ error: 'User must be approved before granting trust' });
    }

    await db.update(schema.users)
      .set({
        isTrusted: true,
        trustedAt: new Date(),
        trustedBy: request.user!.userId,
        maxUploadDurationSeconds: body?.maxUploadDurationSeconds || 60,
        autoAcceptUploads: body?.autoAcceptUploads || false,
      })
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // Revoke trusted status from user
  fastify.post('/users/:id/untrust', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    await db.update(schema.users)
      .set({
        isTrusted: false,
        trustedAt: null,
        trustedBy: null,
        autoAcceptUploads: false,
      })
      .where(eq(schema.users.id, parseInt(id)));

    return { success: true };
  });

  // Update user's upload settings
  fastify.put('/users/:id/upload-settings', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { maxUploadDurationSeconds, autoAcceptUploads } = request.body as {
      maxUploadDurationSeconds?: number;
      autoAcceptUploads?: boolean;
    };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(id)),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    if (!user.isTrusted) {
      return reply.status(400).send({ error: 'User is not a trusted user' });
    }

    const updates: Record<string, unknown> = {};
    if (maxUploadDurationSeconds !== undefined) {
      updates.maxUploadDurationSeconds = Math.max(1, Math.min(maxUploadDurationSeconds, 3600)); // 1s to 1hr
    }
    if (autoAcceptUploads !== undefined) {
      updates.autoAcceptUploads = autoAcceptUploads;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(schema.users)
        .set(updates)
        .where(eq(schema.users.id, parseInt(id)));
    }

    return { success: true };
  });

  // ==========================================
  // Session Management
  // ==========================================

  // List sessions
  fastify.get('/sessions', async (request, reply) => {
    const query = request.query as {
      limit?: string;
      offset?: string;
      filter?: 'all' | 'active' | 'banned';
      country?: string;  // Filter by country code
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');
    const filter = query.filter || 'all';
    const countryFilter = query.country;
    const activeThreshold = new Date(Date.now() - 2 * 60 * 1000); // 2 minutes

    // Build where clause based on filters
    const conditions = [];
    if (filter === 'active') {
      conditions.push(gt(schema.sessions.lastSeenAt, activeThreshold));
    }
    if (countryFilter) {
      conditions.push(eq(schema.sessions.country, countryFilter));
    }
    // Note: 'banned' filter requires subquery, handled below

    // Base query for sessions with geo and user info
    let sessionsQuery = db.select({
      id: schema.sessions.id,
      createdAt: schema.sessions.createdAt,
      lastSeenAt: schema.sessions.lastSeenAt,
      firstSeenAt: schema.sessions.firstSeenAt,
      ipAddress: schema.sessions.ipAddress,
      userAgent: schema.sessions.userAgent,
      deviceType: schema.sessions.deviceType,
      browser: schema.sessions.browser,
      os: schema.sessions.os,
      // Geo fields
      country: schema.sessions.country,
      countryName: schema.sessions.countryName,
      region: schema.sessions.region,
      city: schema.sessions.city,
      timezone: schema.sessions.timezone,
      // User correlation
      userId: schema.sessions.userId,
      // Analytics
      visitCount: schema.sessions.visitCount,
    })
      .from(schema.sessions);

    if (conditions.length > 0) {
      sessionsQuery = sessionsQuery.where(and(...conditions)) as typeof sessionsQuery;
    }

    const sessions = await sessionsQuery
      .limit(limit)
      .offset(offset)
      .orderBy(desc(schema.sessions.lastSeenAt));

    // Get all session bans for filtering
    const allBans = await db.query.sessionBans.findMany();
    const bannedSessionIds = new Set(allBans.map(b => b.sessionId));

    // Filter banned sessions if needed
    let filteredSessions = sessions;
    if (filter === 'banned') {
      filteredSessions = sessions.filter(s => bannedSessionIds.has(s.id));
    }

    // Batch lookup user info for sessions with userId
    const userIds = [...new Set(filteredSessions.map(s => s.userId).filter(Boolean))] as number[];
    const usersMap = new Map<number, string>();
    if (userIds.length > 0) {
      const users = await db.select({ id: schema.users.id, username: schema.users.username })
        .from(schema.users)
        .where(inArray(schema.users.id, userIds));
      users.forEach(u => usersMap.set(u.id, u.username));
    }

    // Get engagement stats for each session
    const sessionsWithStats = await Promise.all(
      filteredSessions.map(async (session) => {
        const [upvoteCount] = await db.select({ count: count() })
          .from(schema.upvotes)
          .where(eq(schema.upvotes.sessionId, session.id));
        const [commentCount] = await db.select({ count: count() })
          .from(schema.comments)
          .where(eq(schema.comments.sessionId, session.id));
        const [viewCount] = await db.select({ count: count() })
          .from(schema.views)
          .where(eq(schema.views.sessionId, session.id));

        // Check if banned
        const ban = allBans.find(b => b.sessionId === session.id);

        // Determine if online (lastSeenAt within threshold)
        const isOnline = session.lastSeenAt ? session.lastSeenAt > activeThreshold : false;

        // Compute session duration (time between first and last seen)
        const durationSeconds = session.firstSeenAt && session.lastSeenAt
          ? Math.floor((session.lastSeenAt.getTime() - session.firstSeenAt.getTime()) / 1000)
          : null;

        return {
          ...session,
          upvoteCount: upvoteCount.count,
          commentCount: commentCount.count,
          viewCount: viewCount.count,
          isBanned: !!ban,
          banReason: ban?.reason,
          isOnline,
          // User correlation
          username: session.userId ? usersMap.get(session.userId) ?? null : null,
          // Computed duration
          durationSeconds,
        };
      })
    );

    // Get online count
    const [onlineCountResult] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(gt(schema.sessions.lastSeenAt, activeThreshold));

    // Get total count
    const [totalResult] = await db.select({ count: count() })
      .from(schema.sessions);

    return {
      data: sessionsWithStats,
      meta: {
        total: totalResult.count,
        onlineCount: onlineCountResult.count,
      },
    };
  });

  // Session analytics
  fastify.get('/sessions/analytics', async (request, reply) => {
    const now = new Date();
    const activeThreshold = new Date(Date.now() - 2 * 60 * 1000); // 2 minutes
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // Get total sessions
    const [totalResult] = await db.select({ count: count() })
      .from(schema.sessions);

    // Get online count
    const [onlineResult] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(gt(schema.sessions.lastSeenAt, activeThreshold));

    // Get return visitors (visitCount > 1)
    const [returnVisitorsResult] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(gt(schema.sessions.visitCount, 1));

    // Get sessions with geo data
    const [withGeoResult] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(isNotNull(schema.sessions.country));

    // Get country distribution (top 10)
    const countryDistribution = await db.select({
      country: schema.sessions.country,
      countryName: schema.sessions.countryName,
      count: count(),
    })
      .from(schema.sessions)
      .where(isNotNull(schema.sessions.country))
      .groupBy(schema.sessions.country, schema.sessions.countryName)
      .orderBy(desc(count()))
      .limit(10);

    // Get sessions linked to users
    const [linkedUsersResult] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(isNotNull(schema.sessions.userId));

    // Get sessions active in last 24 hours for peak hours analysis
    const recentSessions = await db.select({
      lastSeenAt: schema.sessions.lastSeenAt,
    })
      .from(schema.sessions)
      .where(gt(schema.sessions.lastSeenAt, twentyFourHoursAgo));

    // Compute peak hours (UTC)
    const hourCounts: Record<number, number> = {};
    for (let i = 0; i < 24; i++) hourCounts[i] = 0;
    recentSessions.forEach(s => {
      if (s.lastSeenAt) {
        const hour = s.lastSeenAt.getUTCHours();
        hourCounts[hour]++;
      }
    });
    const peakHours = Object.entries(hourCounts)
      .map(([hour, count]) => ({ hour: parseInt(hour), count }))
      .sort((a, b) => b.count - a.count);

    // Calculate average session duration for sessions with both timestamps
    const durationsResult = await db.select({
      firstSeenAt: schema.sessions.firstSeenAt,
      lastSeenAt: schema.sessions.lastSeenAt,
    })
      .from(schema.sessions)
      .where(and(
        isNotNull(schema.sessions.firstSeenAt),
        isNotNull(schema.sessions.lastSeenAt)
      ))
      .limit(1000); // Sample for performance

    let avgDurationSeconds = 0;
    if (durationsResult.length > 0) {
      const totalDuration = durationsResult.reduce((sum, s) => {
        if (s.firstSeenAt && s.lastSeenAt) {
          return sum + (s.lastSeenAt.getTime() - s.firstSeenAt.getTime()) / 1000;
        }
        return sum;
      }, 0);
      avgDurationSeconds = Math.floor(totalDuration / durationsResult.length);
    }

    return {
      totalSessions: totalResult.count,
      onlineNow: onlineResult.count,
      returnVisitors: returnVisitorsResult.count,
      returnVisitorRate: totalResult.count > 0
        ? (returnVisitorsResult.count / totalResult.count * 100).toFixed(1)
        : '0',
      sessionsWithGeo: withGeoResult.count,
      linkedToUsers: linkedUsersResult.count,
      countryDistribution,
      peakHours: peakHours.slice(0, 5), // Top 5 peak hours
      avgDurationSeconds,
      uniqueCountries: countryDistribution.length,
    };
  });

  // Ban session
  fastify.post('/sessions/:id/ban', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { reason, durationDays } = request.body as {
      reason?: string;
      durationDays?: number;
    };

    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, id),
    });

    if (!session) {
      return reply.status(404).send({ error: 'Session not found' });
    }

    // Check if already banned
    const existingBan = await db.query.sessionBans.findFirst({
      where: eq(schema.sessionBans.sessionId, id),
    });

    if (existingBan) {
      return reply.status(400).send({ error: 'Session is already banned' });
    }

    const expiresAt = durationDays
      ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000)
      : null;

    await db.insert(schema.sessionBans).values({
      sessionId: id,
      reason,
      bannedBy: request.user!.userId,
      expiresAt,
      createdAt: new Date(),
    });

    return { success: true };
  });

  // Unban session
  fastify.post('/sessions/:id/unban', async (request, reply) => {
    const { id } = request.params as { id: string };

    await db.delete(schema.sessionBans)
      .where(eq(schema.sessionBans.sessionId, id));

    return { success: true };
  });

  // Bulk ban sessions
  fastify.post('/sessions/bulk-ban', async (request, reply) => {
    const { sessionIds, reason, durationDays } = request.body as {
      sessionIds: string[];
      reason?: string;
      durationDays?: number;
    };

    if (!sessionIds || !Array.isArray(sessionIds) || sessionIds.length === 0) {
      return reply.status(400).send({ error: 'sessionIds array required' });
    }

    const expiresAt = durationDays
      ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000)
      : null;

    let bannedCount = 0;

    // Insert bans for all sessions (skip already banned)
    for (const sessionId of sessionIds) {
      const existing = await db.query.sessionBans.findFirst({
        where: eq(schema.sessionBans.sessionId, sessionId),
      });
      if (!existing) {
        await db.insert(schema.sessionBans).values({
          sessionId,
          reason,
          bannedBy: request.user!.userId,
          expiresAt,
          createdAt: new Date(),
        });
        bannedCount++;
      }
    }

    return { success: true, bannedCount };
  });

  // Get session activity timeline
  fastify.get('/sessions/:id/activity', async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { limit?: string };
    const limit = Math.min(parseInt(query.limit || '20'), 50);

    // Verify session exists
    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, id),
    });

    if (!session) {
      return reply.status(404).send({ error: 'Session not found' });
    }

    // Fetch recent views
    const views = await db.select({
      id: schema.views.id,
      mediaId: schema.views.mediaId,
      createdAt: schema.views.createdAt,
      mediaTitle: schema.publicMedia.filename,
    })
      .from(schema.views)
      .leftJoin(schema.publicMedia, eq(schema.views.mediaId, schema.publicMedia.id))
      .where(eq(schema.views.sessionId, id))
      .orderBy(desc(schema.views.createdAt))
      .limit(limit);

    // Fetch recent upvotes
    const upvotes = await db.select({
      id: schema.upvotes.id,
      mediaId: schema.upvotes.mediaId,
      createdAt: schema.upvotes.createdAt,
      mediaTitle: schema.publicMedia.filename,
    })
      .from(schema.upvotes)
      .leftJoin(schema.publicMedia, eq(schema.upvotes.mediaId, schema.publicMedia.id))
      .where(eq(schema.upvotes.sessionId, id))
      .orderBy(desc(schema.upvotes.createdAt))
      .limit(limit);

    // Fetch recent comments
    const comments = await db.select({
      id: schema.comments.id,
      mediaId: schema.comments.mediaId,
      content: schema.comments.content,
      createdAt: schema.comments.createdAt,
      mediaTitle: schema.publicMedia.filename,
    })
      .from(schema.comments)
      .leftJoin(schema.publicMedia, eq(schema.comments.mediaId, schema.publicMedia.id))
      .where(eq(schema.comments.sessionId, id))
      .orderBy(desc(schema.comments.createdAt))
      .limit(limit);

    // Merge and sort by timestamp
    const activity = [
      ...views.map(v => ({ type: 'view' as const, ...v })),
      ...upvotes.map(u => ({ type: 'upvote' as const, ...u })),
      ...comments.map(c => ({ type: 'comment' as const, ...c })),
    ]
      .sort((a, b) => {
        const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return dateB - dateA;
      })
      .slice(0, limit);

    return { data: activity };
  });

  // Get online session count
  fastify.get('/sessions/online-count', async (request, reply) => {
    const activeThreshold = new Date(Date.now() - 2 * 60 * 1000); // 2 minutes
    const [result] = await db.select({ count: count() })
      .from(schema.sessions)
      .where(gt(schema.sessions.lastSeenAt, activeThreshold));

    return { onlineCount: result.count };
  });

  // Real-time session status updates (SSE)
  fastify.get('/sessions/stream', async (request, reply) => {
    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('Access-Control-Allow-Origin', '*');

    const activeThreshold = () => new Date(Date.now() - 2 * 60 * 1000);

    const sendUpdate = async () => {
      try {
        const sessions = await db.select({
          id: schema.sessions.id,
          lastSeenAt: schema.sessions.lastSeenAt,
        })
          .from(schema.sessions)
          .orderBy(desc(schema.sessions.lastSeenAt))
          .limit(100);

        const threshold = activeThreshold();
        const data = sessions.map(s => ({
          id: s.id,
          isOnline: s.lastSeenAt ? s.lastSeenAt > threshold : false,
          lastSeenAt: s.lastSeenAt,
        }));

        // Get online count
        const [onlineCountResult] = await db.select({ count: count() })
          .from(schema.sessions)
          .where(gt(schema.sessions.lastSeenAt, threshold));

        reply.raw.write(`data: ${JSON.stringify({
          type: 'sessions',
          data,
          onlineCount: onlineCountResult.count,
        })}\n\n`);
      } catch (err) {
        console.error('SSE send error:', err);
      }
    };

    // Send initial state
    await sendUpdate();

    // Poll every 10 seconds
    const interval = setInterval(sendUpdate, 10000);

    request.raw.on('close', () => {
      clearInterval(interval);
    });

    // Keep connection open
    return reply;
  });

  // ==========================================
  // Comment Moderation
  // ==========================================

  // List comments for moderation
  fastify.get('/comments', async (request, reply) => {
    const query = request.query as {
      status?: 'all' | 'pending';
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    // Get comments with moderation status
    const comments = await db.select({
      id: schema.comments.id,
      mediaId: schema.comments.mediaId,
      sessionId: schema.comments.sessionId,
      content: schema.comments.content,
      createdAt: schema.comments.createdAt,
      moderationNotes: schema.comments.moderationNotes,
    })
      .from(schema.comments)
      .limit(limit)
      .offset(offset)
      .orderBy(desc(schema.comments.createdAt));

    // Get moderation status for each comment
    const commentsWithModeration = await Promise.all(
      comments.map(async (comment) => {
        const moderation = await db.query.commentModeration.findFirst({
          where: eq(schema.commentModeration.commentId, comment.id),
        });

        // Get media info
        const media = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.id, comment.mediaId),
        });

        return {
          ...comment,
          moderationStatus: moderation?.status || 'pending',
          moderatedAt: moderation?.moderatedAt,
          mediaFilename: media?.filename,
          moderationNotes: comment.moderationNotes,
        };
      })
    );

    // Filter by status if specified
    const filtered = query.status === 'pending'
      ? commentsWithModeration.filter(c => c.moderationStatus === 'pending')
      : commentsWithModeration;

    return { data: filtered };
  });

  // Approve comment
  fastify.post('/comments/:id/approve', async (request, reply) => {
    const { id } = request.params as { id: string };

    const existing = await db.query.commentModeration.findFirst({
      where: eq(schema.commentModeration.commentId, parseInt(id)),
    });

    if (existing) {
      await db.update(schema.commentModeration)
        .set({
          status: 'approved',
          moderatedBy: request.user!.userId,
          moderatedAt: new Date(),
        })
        .where(eq(schema.commentModeration.commentId, parseInt(id)));
    } else {
      await db.insert(schema.commentModeration).values({
        commentId: parseInt(id),
        status: 'approved',
        moderatedBy: request.user!.userId,
        moderatedAt: new Date(),
      });
    }

    return { success: true };
  });

  // Reject/delete comment
  fastify.post('/comments/:id/reject', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { reason, deleteComment } = request.body as {
      reason?: string;
      deleteComment?: boolean;
    };

    if (deleteComment) {
      // Get the comment to find the media
      const comment = await db.query.comments.findFirst({
        where: eq(schema.comments.id, parseInt(id)),
      });

      if (comment) {
        // Delete the comment
        await db.delete(schema.comments)
          .where(eq(schema.comments.id, parseInt(id)));

        // Update denormalized count
        const media = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.id, comment.mediaId),
        });
        if (media) {
          await db.update(schema.publicMedia)
            .set({ commentCount: Math.max(0, (media.commentCount || 0) - 1) })
            .where(eq(schema.publicMedia.id, comment.mediaId));
        }
      }
    } else {
      // Just mark as rejected
      const existing = await db.query.commentModeration.findFirst({
        where: eq(schema.commentModeration.commentId, parseInt(id)),
      });

      if (existing) {
        await db.update(schema.commentModeration)
          .set({
            status: 'rejected',
            moderatedBy: request.user!.userId,
            moderatedAt: new Date(),
            reason,
          })
          .where(eq(schema.commentModeration.commentId, parseInt(id)));
      } else {
        await db.insert(schema.commentModeration).values({
          commentId: parseInt(id),
          status: 'rejected',
          moderatedBy: request.user!.userId,
          moderatedAt: new Date(),
          reason,
        });
      }
    }

    return { success: true };
  });

  // ==========================================
  // Content Safety / Flagged Comments
  // ==========================================

  // List flagged comments
  fastify.get('/comments/flagged', async (request, reply) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const comments = await db.select({
      id: schema.comments.id,
      mediaId: schema.comments.mediaId,
      sessionId: schema.comments.sessionId,
      userId: schema.comments.userId,
      content: schema.comments.content,
      createdAt: schema.comments.createdAt,
      safetyStatus: schema.comments.safetyStatus,
      safetyCategories: schema.comments.safetyCategories,
      safetyReasoning: schema.comments.safetyReasoning,
      safetyCheckedAt: schema.comments.safetyCheckedAt,
      moderationNotes: schema.comments.moderationNotes,
      username: schema.users.username,
      mediaFilename: schema.publicMedia.filename,
    })
      .from(schema.comments)
      .leftJoin(schema.users, eq(schema.comments.userId, schema.users.id))
      .leftJoin(schema.publicMedia, eq(schema.comments.mediaId, schema.publicMedia.id))
      .where(eq(schema.comments.safetyStatus, 'flagged'))
      .orderBy(desc(schema.comments.createdAt))
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db.select({ total: count() })
      .from(schema.comments)
      .where(eq(schema.comments.safetyStatus, 'flagged'));

    return { data: comments, total, limit, offset };
  });

  // Mark flagged comment as safe (admin override)
  fastify.post('/comments/:id/mark-safe', async (request, reply) => {
    const { id } = request.params as { id: string };

    const comment = await db.query.comments.findFirst({
      where: eq(schema.comments.id, parseInt(id)),
    });

    if (!comment) {
      return reply.status(404).send({ error: 'Comment not found' });
    }

    await db.update(schema.comments)
      .set({
        safetyStatus: 'safe',
        safetyReasoning: `Marked safe by admin (userId: ${request.user!.userId}) at ${new Date().toISOString()}`,
      })
      .where(eq(schema.comments.id, parseInt(id)));

    return { success: true };
  });

  // Add or update moderation notes on a comment
  fastify.put('/comments/:id/notes', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { notes } = request.body as { notes?: string };
    const commentId = parseInt(id);

    if (isNaN(commentId)) {
      return reply.status(400).send({ error: 'Invalid comment ID' });
    }

    const comment = await db.query.comments.findFirst({
      where: eq(schema.comments.id, commentId),
    });

    if (!comment) {
      return reply.status(404).send({ error: 'Comment not found' });
    }

    // Update moderation notes (can be empty to clear)
    await db.update(schema.comments)
      .set({
        moderationNotes: notes?.trim() || null,
      })
      .where(eq(schema.comments.id, commentId));

    // Update lastModerationAction on the user if they have one
    if (comment.userId) {
      await db.update(schema.users)
        .set({ lastModerationAction: new Date() })
        .where(eq(schema.users.id, comment.userId));
    }

    return { success: true };
  });

  // Re-check comment safety
  fastify.post('/comments/:id/recheck', async (request, reply) => {
    const { id } = request.params as { id: string };

    const comment = await db.query.comments.findFirst({
      where: eq(schema.comments.id, parseInt(id)),
    });

    if (!comment) {
      return reply.status(404).send({ error: 'Comment not found' });
    }

    await db.update(schema.comments)
      .set({ safetyStatus: 'pending' })
      .where(eq(schema.comments.id, parseInt(id)));

    queueSafetyCheck(parseInt(id));

    return { success: true, message: 'Safety check queued' };
  });

  // Get safety check statistics
  fastify.get('/safety/stats', async (request, reply) => {
    const [pending, safe, flagged, error, pendingModeration, hiddenComments] = await Promise.all([
      db.select({ count: count() }).from(schema.comments).where(eq(schema.comments.safetyStatus, 'pending')),
      db.select({ count: count() }).from(schema.comments).where(eq(schema.comments.safetyStatus, 'safe')),
      db.select({ count: count() }).from(schema.comments).where(eq(schema.comments.safetyStatus, 'flagged')),
      db.select({ count: count() }).from(schema.comments).where(eq(schema.comments.safetyStatus, 'error')),
      // Word filter moderation stats
      db.select({ count: count() }).from(schema.commentModeration).where(eq(schema.commentModeration.status, 'pending')),
      db.select({ count: count() }).from(schema.comments).where(eq(schema.comments.isHidden, true)),
    ]);

    const ollamaHealthy = await checkOllamaHealth();

    return {
      pending: pending[0].count,
      safe: safe[0].count,
      flagged: flagged[0].count,
      error: error[0].count,
      // Word filter moderation counts
      pendingModeration: pendingModeration[0].count,
      hiddenComments: hiddenComments[0].count,
      ollamaHealthy,
    };
  });

  // ==========================================
  // Moderation Settings
  // ==========================================

  // Get moderation settings
  fastify.get('/moderation/settings', async () => {
    const settings = await getModerationSettings();
    return settings;
  });

  // Update moderation settings
  fastify.put('/moderation/settings', async (request) => {
    const updates = request.body as Partial<ModerationSettings>;
    const settings = await updateModerationSettings(updates);
    return { success: true, settings };
  });

  // Get word lists (default + custom)
  fastify.get('/moderation/word-lists', async (request) => {
    const query = request.query as { level?: 'low' | 'medium' | 'high' };

    // Get default words for each level
    const defaultWords = {
      low: getWordsForLevel('low'),
      medium: getWordsForLevel('medium'),
      high: getWordsForLevel('high'),
    };

    // Get custom words with IDs for deletion
    const customWordsWithIds = await db.query.moderationWordLists.findMany({
      where: eq(schema.moderationWordLists.level, 'custom'),
    });

    return {
      default: query.level ? { [query.level]: defaultWords[query.level] } : defaultWords,
      custom: customWordsWithIds.map((w: { id: number; word: string; createdAt: Date | null }) => ({ id: w.id, word: w.word, createdAt: w.createdAt })),
    };
  });

  // Add custom word
  fastify.post('/moderation/word-lists', async (request, reply) => {
    const { word } = request.body as { word: string };

    if (!word || typeof word !== 'string' || word.trim().length === 0) {
      return reply.status(400).send({ error: 'Word is required' });
    }

    const cleanWord = word.toLowerCase().trim();

    // Check if word already exists
    const existing = await db.query.moderationWordLists.findFirst({
      where: and(
        eq(schema.moderationWordLists.level, 'custom'),
        eq(schema.moderationWordLists.word, cleanWord)
      ),
    });

    if (existing) {
      return reply.status(400).send({ error: 'Word already exists in custom list' });
    }

    await addCustomWord(cleanWord, request.user!.userId);

    return { success: true, word: cleanWord };
  });

  // Remove custom word
  fastify.delete('/moderation/word-lists/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const wordId = parseInt(id);

    if (isNaN(wordId)) {
      return reply.status(400).send({ error: 'Invalid word ID' });
    }

    // Verify it's a custom word
    const word = await db.query.moderationWordLists.findFirst({
      where: and(
        eq(schema.moderationWordLists.id, wordId),
        eq(schema.moderationWordLists.level, 'custom')
      ),
    });

    if (!word) {
      return reply.status(404).send({ error: 'Custom word not found' });
    }

    await removeCustomWord(wordId);

    return { success: true };
  });

  // Unhide a hidden comment
  fastify.post('/comments/:id/unhide', async (request, reply) => {
    const { id } = request.params as { id: string };
    const commentId = parseInt(id);
    void reply;

    if (isNaN(commentId)) {
      return reply.status(400).send({ error: 'Invalid comment ID' });
    }

    const comment = await db.query.comments.findFirst({
      where: eq(schema.comments.id, commentId),
    });

    if (!comment) {
      return reply.status(404).send({ error: 'Comment not found' });
    }

    if (!comment.isHidden) {
      return reply.status(400).send({ error: 'Comment is not hidden' });
    }

    await db.update(schema.comments)
      .set({
        isHidden: false,
        hiddenAt: null,
        hiddenReason: null,
      })
      .where(eq(schema.comments.id, commentId));

    // Also approve the comment
    const existing = await db.query.commentModeration.findFirst({
      where: eq(schema.commentModeration.commentId, commentId),
    });

    if (existing) {
      await db.update(schema.commentModeration)
        .set({
          status: 'approved',
          moderatedBy: request.user!.userId,
          moderatedAt: new Date(),
        })
        .where(eq(schema.commentModeration.commentId, commentId));
    } else {
      await db.insert(schema.commentModeration).values({
        commentId,
        status: 'approved',
        moderatedBy: request.user!.userId,
        moderatedAt: new Date(),
      });
    }

    return { success: true };
  });

  // Get hidden comments
  fastify.get('/comments/hidden', async (request) => {
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const comments = await db.select({
      id: schema.comments.id,
      mediaId: schema.comments.mediaId,
      sessionId: schema.comments.sessionId,
      userId: schema.comments.userId,
      content: schema.comments.content,
      createdAt: schema.comments.createdAt,
      safetyStatus: schema.comments.safetyStatus,
      safetyCategories: schema.comments.safetyCategories,
      safetyReasoning: schema.comments.safetyReasoning,
      isHidden: schema.comments.isHidden,
      hiddenAt: schema.comments.hiddenAt,
      hiddenReason: schema.comments.hiddenReason,
      moderationNotes: schema.comments.moderationNotes,
      username: schema.users.username,
      mediaFilename: schema.publicMedia.filename,
    })
      .from(schema.comments)
      .leftJoin(schema.users, eq(schema.comments.userId, schema.users.id))
      .leftJoin(schema.publicMedia, eq(schema.comments.mediaId, schema.publicMedia.id))
      .where(eq(schema.comments.isHidden, true))
      .orderBy(desc(schema.comments.hiddenAt))
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db.select({ total: count() })
      .from(schema.comments)
      .where(eq(schema.comments.isHidden, true));

    return { data: comments, total, limit, offset };
  });

  // ==========================================
  // Statistics
  // ==========================================

  fastify.get('/stats', async (request, reply) => {
    const [
      [{ totalUsers }],
      [{ pendingUsers }],
      [{ totalSessions }],
      [{ bannedSessions }],
      [{ totalComments }],
      [{ totalViews }],
      [{ totalUpvotes }],
    ] = await Promise.all([
      db.select({ totalUsers: count() }).from(schema.users),
      db.select({ pendingUsers: count() })
        .from(schema.users)
        .where(eq(schema.users.status, 'pending')),
      db.select({ totalSessions: count() }).from(schema.sessions),
      db.select({ bannedSessions: count() }).from(schema.sessionBans),
      db.select({ totalComments: count() }).from(schema.comments),
      db.select({ totalViews: count() }).from(schema.views),
      db.select({ totalUpvotes: count() }).from(schema.upvotes),
    ]);

    // Count pending comments
    const allComments = await db.select({ id: schema.comments.id })
      .from(schema.comments);

    let pendingComments = 0;
    for (const comment of allComments) {
      const moderation = await db.query.commentModeration.findFirst({
        where: eq(schema.commentModeration.commentId, comment.id),
      });
      if (!moderation || moderation.status === 'pending') {
        pendingComments++;
      }
    }

    return {
      users: { total: totalUsers, pending: pendingUsers },
      sessions: { total: totalSessions, banned: bannedSessions },
      comments: { total: totalComments, pending: pendingComments },
      engagement: { views: totalViews, upvotes: totalUpvotes },
    };
  });

  // ==========================================
  // Directory Health Check
  // ==========================================

  // Check read permissions for public video directories
  fastify.get('/health/directories', async (request, reply) => {
    const directories = {
      playback: PLAYBACK_PATH,
      curated: CURATED_PATH,
      compilations: COMPILATIONS_PATH,
      videos: VIDEOS_PATH,
    };

    const results: Record<string, {
      exists: boolean;
      readable: boolean;
      fileCount: number;
      permissionIssue: boolean;
      error?: string;
    }> = {};

    for (const [name, dirPath] of Object.entries(directories)) {
      try {
        const exists = existsSync(dirPath);
        if (!exists) {
          results[name] = { exists: false, readable: false, fileCount: 0, permissionIssue: false };
          continue;
        }

        // Try to read directory
        const files = readdirSync(dirPath);
        const videoFiles = files.filter(f => f.endsWith('.mp4') || f.endsWith('.webm'));

        // Check if files have read permission for "others" (nginx runs as different user)
        let permissionIssue = false;
        for (const file of videoFiles.slice(0, 5)) {
          const filePath = join(dirPath, file);
          const stats = statSync(filePath);
          const mode = stats.mode;
          const othersRead = mode & 0o004; // Check "others" read bit
          if (!othersRead) {
            permissionIssue = true;
            break;
          }
        }

        results[name] = {
          exists: true,
          readable: true,
          fileCount: videoFiles.length,
          permissionIssue,
        };
      } catch (err) {
        results[name] = {
          exists: true,
          readable: false,
          fileCount: 0,
          permissionIssue: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        };
      }
    }

    const hasIssues = Object.values(results).some(r => r.permissionIssue || !r.readable);

    return {
      status: hasIssues ? 'warning' : 'ok',
      directories: results,
    };
  });

  // ==========================================
  // Public Media Management
  // ==========================================

  // List public media with filters
  fastify.get('/public-media', async (request, reply) => {
    const query = request.query as {
      category?: 'compilations' | 'curated' | 'playback' | 'videos';
      isLocked?: 'true' | 'false';
      search?: string;
      sort?: 'recent' | 'popular' | 'most_viewed';
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];
    if (query.category) {
      conditions.push(eq(schema.publicMedia.category, query.category));
    }
    if (query.isLocked !== undefined) {
      conditions.push(eq(schema.publicMedia.isLocked, query.isLocked === 'true'));
    }
    if (query.search) {
      conditions.push(like(schema.publicMedia.filename, `%${escapeLikePattern(query.search)}%`));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // Determine sort order
    let orderBy;
    switch (query.sort) {
      case 'popular':
        orderBy = desc(schema.publicMedia.upvoteCount);
        break;
      case 'most_viewed':
        orderBy = desc(schema.publicMedia.viewCount);
        break;
      default:
        orderBy = desc(schema.publicMedia.createdAt);
    }

    const [media, [{ total }]] = await Promise.all([
      db.select()
        .from(schema.publicMedia)
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset(offset),
      db.select({ total: count() })
        .from(schema.publicMedia)
        .where(where),
    ]);

    return { data: media, total, limit, offset };
  });

  // Lock single video
  fastify.post('/public-media/:id/lock', async (request, reply) => {
    const { id } = request.params as { id: string };

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, parseInt(id)),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    await db.update(schema.publicMedia)
      .set({
        isLocked: true,
        lockedAt: new Date(),
        lockedBy: request.user!.userId,
      })
      .where(eq(schema.publicMedia.id, parseInt(id)));

    return { success: true };
  });

  // Unlock single video
  fastify.post('/public-media/:id/unlock', async (request, reply) => {
    const { id } = request.params as { id: string };

    const media = await db.query.publicMedia.findFirst({
      where: eq(schema.publicMedia.id, parseInt(id)),
    });

    if (!media) {
      return reply.status(404).send({ error: 'Media not found' });
    }

    await db.update(schema.publicMedia)
      .set({
        isLocked: false,
        lockedAt: null,
        lockedBy: null,
      })
      .where(eq(schema.publicMedia.id, parseInt(id)));

    return { success: true };
  });

  // Bulk lock videos
  fastify.post('/public-media/bulk-lock', async (request, reply) => {
    const { ids } = request.body as { ids: number[] };

    if (!Array.isArray(ids) || ids.length === 0) {
      return reply.status(400).send({ error: 'Video IDs required' });
    }

    await db.update(schema.publicMedia)
      .set({
        isLocked: true,
        lockedAt: new Date(),
        lockedBy: request.user!.userId,
      })
      .where(inArray(schema.publicMedia.id, ids));

    return { success: true, count: ids.length };
  });

  // Bulk unlock videos
  fastify.post('/public-media/bulk-unlock', async (request, reply) => {
    const { ids } = request.body as { ids: number[] };

    if (!Array.isArray(ids) || ids.length === 0) {
      return reply.status(400).send({ error: 'Video IDs required' });
    }

    await db.update(schema.publicMedia)
      .set({
        isLocked: false,
        lockedAt: null,
        lockedBy: null,
      })
      .where(inArray(schema.publicMedia.id, ids));

    return { success: true, count: ids.length };
  });

  // Get locked video stats
  fastify.get('/public-media/stats', async (request, reply) => {
    const [[{ total }], [{ locked }]] = await Promise.all([
      db.select({ total: count() }).from(schema.publicMedia),
      db.select({ locked: count() })
        .from(schema.publicMedia)
        .where(eq(schema.publicMedia.isLocked, true)),
    ]);

    return { total, locked, unlocked: total - locked };
  });

  // Reorder curated playlist
  fastify.put('/public-media/reorder', async (request, reply) => {
    const { items } = request.body as { items: { id: number; position: number }[] };

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array required' });
    }

    // Validate all items have id and position
    for (const item of items) {
      if (typeof item.id !== 'number' || typeof item.position !== 'number') {
        return reply.status(400).send({ error: 'Each item must have id and position' });
      }
    }

    // Update all positions
    for (const item of items) {
      await db.update(schema.publicMedia)
        .set({ position: item.position })
        .where(eq(schema.publicMedia.id, item.id));
    }

    return { success: true, updated: items.length };
  });

  // ==========================================
  // Library Video Thumbnail & Streaming (for visual selector)
  // ==========================================

  // Get thumbnail for a library video (generates on-demand if needed)
  // GET /api/admin/videos/:id/thumbnail
  fastify.get('/videos/:id/thumbnail', async (request, reply) => {
    const { id } = request.params as { id: string };
    const videoId = parseInt(id);

    const video = await db.query.videos.findFirst({
      where: eq(schema.videos.id, videoId),
    });

    if (!video) {
      return reply.status(404).send({ error: 'Video not found' });
    }

    // Check if thumbnail already exists
    if (video.thumbnailPath && existsSync(video.thumbnailPath)) {
      const fileStats = await stat(video.thumbnailPath);
      reply.header('Content-Type', 'image/jpeg');
      reply.header('Content-Length', fileStats.size);
      reply.header('Cache-Control', 'public, max-age=3600');
      return reply.send(createReadStream(video.thumbnailPath));
    }

    // Generate thumbnail on-demand
    const videoPath = video.path;
    if (!existsSync(videoPath)) {
      return reply.status(404).send({ error: 'Video file not found' });
    }

    try {
      const thumbnailFilename = `${videoId}.jpg`;
      const thumbnailPath = join(THUMBNAILS_DIR, thumbnailFilename);

      // Get duration for mid-point thumbnail
      const metadata = await getVideoMetadata(videoPath);
      await generateThumbnail(videoPath, thumbnailPath, metadata.duration);

      // Update video record with thumbnail path
      await db.update(schema.videos)
        .set({ thumbnailPath })
        .where(eq(schema.videos.id, videoId));

      const fileStats = await stat(thumbnailPath);
      reply.header('Content-Type', 'image/jpeg');
      reply.header('Content-Length', fileStats.size);
      reply.header('Cache-Control', 'public, max-age=3600');
      return reply.send(createReadStream(thumbnailPath));
    } catch (err) {
      console.error('Error generating thumbnail:', err);
      return reply.status(500).send({ error: 'Failed to generate thumbnail' });
    }
  });

  // Stream library video for preview
  // GET /api/admin/videos/:id/stream
  fastify.get('/videos/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };
    const videoId = parseInt(id);

    const video = await db.query.videos.findFirst({
      where: eq(schema.videos.id, videoId),
    });

    if (!video) {
      return reply.status(404).send({ error: 'Video not found' });
    }

    const videoPath = video.path;
    if (!existsSync(videoPath)) {
      return reply.status(404).send({ error: 'Video file not found' });
    }

    try {
      const fileStats = await stat(videoPath);
      const range = request.headers.range;

      // Determine MIME type
      const ext = videoPath.toLowerCase().split('.').pop();
      const mimeTypes: Record<string, string> = {
        mp4: 'video/mp4',
        mkv: 'video/x-matroska',
        webm: 'video/webm',
        avi: 'video/x-msvideo',
        mov: 'video/quicktime',
      };
      const contentType = mimeTypes[ext || ''] || 'video/mp4';

      if (range) {
        // Parse range header
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileStats.size - 1;
        const chunkSize = end - start + 1;

        reply.raw.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileStats.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
        });

        return reply.send(createReadStream(videoPath, { start, end }));
      }

      // No range requested - send full file
      reply.header('Content-Type', contentType);
      reply.header('Content-Length', fileStats.size);
      reply.header('Accept-Ranges', 'bytes');
      return reply.send(createReadStream(videoPath));
    } catch (err) {
      console.error('Error streaming video:', err);
      return reply.status(500).send({ error: 'Failed to stream video' });
    }
  });

  // ==========================================
  // Video File Operations
  // ==========================================

  // Copy videos from local library to public directories
  fastify.post('/videos/copy-to-public', async (request, reply) => {
    const { videoIds, category = 'videos' } = request.body as { videoIds: number[]; category?: string };

    if (!Array.isArray(videoIds) || videoIds.length === 0) {
      return reply.status(400).send({ error: 'Video IDs required' });
    }

    // Validate category
    const validCategories = ['videos', 'playback', 'compilations', 'curated', 'quickies'];
    if (!validCategories.includes(category)) {
      return reply.status(400).send({ error: `Invalid category. Must be one of: ${validCategories.join(', ')}` });
    }

    const destDir = CATEGORY_PATHS[category];

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Get all videos
    const videos = await db.select()
      .from(schema.videos)
      .where(inArray(schema.videos.id, videoIds));

    if (videos.length === 0) {
      sendEvent({ type: 'error', message: 'No videos found' });
      reply.raw.end();
      return;
    }

    // Validate duration for quickies - only videos <=60 seconds allowed
    let filteredVideos = videos;
    if (category === 'quickies') {
      const invalidVideos = videos.filter(v => !v.durationSeconds || v.durationSeconds > 60);
      if (invalidVideos.length > 0) {
        if (invalidVideos.length === videos.length) {
          // All videos are invalid
          sendEvent({
            type: 'error',
            message: 'All selected videos exceed 60 seconds. Quickies must be 60 seconds or less.',
            invalidCount: invalidVideos.length,
          });
          reply.raw.end();
          return;
        }
        // Send warning for skipped videos
        sendEvent({
          type: 'validation_warning',
          message: `${invalidVideos.length} video(s) exceed 60 seconds and will be skipped`,
          skippedCount: invalidVideos.length,
        });
        // Filter to only valid videos
        filteredVideos = videos.filter(v => v.durationSeconds && v.durationSeconds <= 60);
      }
    }

    sendEvent({ type: 'start', totalFiles: filteredVideos.length, category });

    const results: Array<{ videoId: number; publicMediaId?: number; filename: string; success: boolean; error?: string }> = [];
    let completed = 0;

    for (const video of filteredVideos) {
      const filename = basename(video.path);
      sendEvent({ type: 'progress', currentFile: filename, completed, total: filteredVideos.length });

      try {
        // Check if file exists on source
        await stat(video.path);

        // Destination path
        const destPath = join(destDir, filename);

        // Check if already exists in publicMedia
        const existing = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.path, destPath),
        });

        if (existing) {
          results.push({ videoId: video.id, publicMediaId: existing.id, filename, success: true });
          completed++;
          sendEvent({ type: 'file_complete', videoId: video.id, publicMediaId: existing.id, filename, skipped: true });
          continue;
        }

        // Copy file using streams for large files
        await copyFile(video.path, destPath);

        // Get metadata for the copied file
        const metadata = await getVideoMetadata(destPath);

        // Generate thumbnail
        const thumbnailFilename = `public_${category}_${filename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbnailPath = join(THUMBNAILS_DIR, thumbnailFilename);

        try {
          await generateThumbnail(destPath, thumbnailPath, metadata.duration);
        } catch (thumbErr) {
          // Thumbnail generation failure is non-fatal
          console.error(`Thumbnail generation failed for ${filename}:`, thumbErr);
        }

        // Insert into publicMedia
        const [inserted] = await db.insert(schema.publicMedia).values({
          path: destPath,
          filename,
          category: category as 'videos' | 'playback' | 'compilations' | 'curated',
          durationSeconds: metadata.duration,
          quality: metadata.quality,
          orientation: metadata.orientation,
          thumbnailPath,
          viewCount: 0,
          upvoteCount: 0,
          commentCount: 0,
          totalWatchTime: 0,
          createdAt: new Date(),
        }).returning();

        // Auto-tag with performers from digest (if any)
        try {
          await autoTagPublicMediaWithPerformers(inserted.id, video.path);
        } catch (tagErr) {
          console.warn(`Auto-tagging performers failed for ${filename}:`, tagErr);
        }

        results.push({ videoId: video.id, publicMediaId: inserted.id, filename, success: true });
        completed++;
        sendEvent({ type: 'file_complete', videoId: video.id, publicMediaId: inserted.id, filename });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ videoId: video.id, filename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', videoId: video.id, filename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // Delete videos from public folder
  fastify.post('/videos/delete-from-public', async (request, reply) => {
    const { publicMediaIds } = request.body as { publicMediaIds: number[] };

    if (!Array.isArray(publicMediaIds) || publicMediaIds.length === 0) {
      return reply.status(400).send({ error: 'Public media IDs required' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Get all public media entries
    const mediaEntries = await db.select()
      .from(schema.publicMedia)
      .where(inArray(schema.publicMedia.id, publicMediaIds));

    if (mediaEntries.length === 0) {
      sendEvent({ type: 'error', message: 'No media entries found' });
      reply.raw.end();
      return;
    }

    sendEvent({ type: 'start', totalFiles: mediaEntries.length });

    const results: Array<{ id: number; filename: string; success: boolean; error?: string }> = [];
    let completed = 0;

    for (const media of mediaEntries) {
      sendEvent({ type: 'progress', currentFile: media.filename, completed, total: mediaEntries.length });

      try {
        // Delete physical file
        try {
          await unlink(media.path);
        } catch (unlinkErr) {
          // File might already be deleted, continue with DB cleanup
          console.warn(`File not found for deletion: ${media.path}`);
        }

        // Delete thumbnail if exists
        if (media.thumbnailPath) {
          try {
            await unlink(media.thumbnailPath);
          } catch {
            // Thumbnail deletion is non-fatal
          }
        }

        // Delete from database (cascade will handle related records)
        await db.delete(schema.publicMedia)
          .where(eq(schema.publicMedia.id, media.id));

        results.push({ id: media.id, filename: media.filename, success: true });
        completed++;
        sendEvent({ type: 'file_complete', id: media.id, filename: media.filename });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ id: media.id, filename: media.filename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', id: media.id, filename: media.filename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // Delete videos from local library (permanent)
  fastify.post('/videos/delete-local', async (request, reply) => {
    const { videoIds } = request.body as { videoIds: number[] };

    if (!Array.isArray(videoIds) || videoIds.length === 0) {
      return reply.status(400).send({ error: 'Video IDs required' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Get all videos
    const videos = await db.select()
      .from(schema.videos)
      .where(inArray(schema.videos.id, videoIds));

    if (videos.length === 0) {
      sendEvent({ type: 'error', message: 'No videos found' });
      reply.raw.end();
      return;
    }

    sendEvent({ type: 'start', totalFiles: videos.length });

    const results: Array<{ id: number; filename: string; success: boolean; error?: string }> = [];
    let completed = 0;

    for (const video of videos) {
      const filename = basename(video.path);
      sendEvent({ type: 'progress', currentFile: filename, completed, total: videos.length });

      try {
        // Delete physical file
        await unlink(video.path);

        // Delete thumbnail if exists
        if (video.thumbnailPath) {
          try {
            await unlink(video.thumbnailPath);
          } catch {
            // Thumbnail deletion is non-fatal
          }
        }

        // Delete from database
        await db.delete(schema.videos)
          .where(eq(schema.videos.id, video.id));

        results.push({ id: video.id, filename, success: true });
        completed++;
        sendEvent({ type: 'file_complete', id: video.id, filename });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ id: video.id, filename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', id: video.id, filename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // Move videos from local library to inbox (true move - deletes original)
  fastify.post('/videos/move-to-inbox', async (request, reply) => {
    const { videoIds } = request.body as { videoIds: number[] };

    if (!Array.isArray(videoIds) || videoIds.length === 0) {
      return reply.status(400).send({ error: 'Video IDs required' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Get all videos
    const videos = await db.select()
      .from(schema.videos)
      .where(inArray(schema.videos.id, videoIds));

    if (videos.length === 0) {
      sendEvent({ type: 'error', message: 'No videos found' });
      reply.raw.end();
      return;
    }

    sendEvent({ type: 'start', totalFiles: videos.length });

    const results: Array<{ id: number; filename: string; success: boolean; error?: string }> = [];
    let completed = 0;

    for (const video of videos) {
      const filename = basename(video.path);
      sendEvent({ type: 'progress', currentFile: filename, completed, total: videos.length });

      try {
        // Check if already in inbox
        if (video.path.startsWith(INBOX_PATH)) {
          results.push({ id: video.id, filename, success: true });
          completed++;
          sendEvent({ type: 'file_complete', id: video.id, filename, skipped: true, message: 'Already in inbox' });
          continue;
        }

        // Check if source file exists
        if (!existsSync(video.path)) {
          throw new Error('Source file not found on disk');
        }

        // Determine destination path in inbox (handle collisions)
        let destPath = join(INBOX_PATH, filename);
        if (existsSync(destPath)) {
          const ext = filename.substring(filename.lastIndexOf('.'));
          const baseName = filename.substring(0, filename.lastIndexOf('.'));
          const timestamp = Date.now();
          destPath = join(INBOX_PATH, `${baseName}_${timestamp}${ext}`);
        }

        // Copy file to inbox
        await copyFile(video.path, destPath);
        // Ensure file is readable by all (0644)
        await chmod(destPath, 0o644);

        // Delete original file
        await unlink(video.path);

        // Delete thumbnail if exists
        if (video.thumbnailPath) {
          try {
            await unlink(video.thumbnailPath);
          } catch {
            // Thumbnail deletion is non-fatal
          }
        }

        // Delete from database
        await db.delete(schema.videos)
          .where(eq(schema.videos.id, video.id));

        results.push({ id: video.id, filename, success: true });
        completed++;
        sendEvent({ type: 'file_complete', id: video.id, filename });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ id: video.id, filename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', id: video.id, filename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // ==========================================
  // Local Directory Operations
  // ==========================================

  // Local library paths
  const LOCAL_LIBRARY_PATHS: Record<string, string> = {
    studios: process.env.SOURCE_LIBRARY || '/media/local/studios',
    gifs: process.env.GIFS_PATH || '/media/local/gifs',
    private: process.env.PRIVATE_PATH || '/media/local/private',
  };

  // Sanitize subdirectory to prevent path traversal attacks
  function sanitizeSubdirectory(baseDir: string, subdirectory: string): string | null {
    // Normalize and resolve the path
    const resolvedBase = resolve(baseDir);
    const resolved = resolve(baseDir, subdirectory);
    // Verify it stays within the base directory
    if (!resolved.startsWith(resolvedBase + sep) && resolved !== resolvedBase) {
      return null;
    }
    return resolved;
  }

  // Get available local directories for move operation
  fastify.get('/local-directories', async () => {
    const directories: Array<{
      type: string;
      label: string;
      path: string;
      subdirectories: Array<{ name: string; path: string }>;
    }> = [];

    for (const [type, basePath] of Object.entries(LOCAL_LIBRARY_PATHS)) {
      try {
        const exists = existsSync(basePath);
        if (!exists) {
          continue;
        }

        // Get subdirectories
        const entries = readdirSync(basePath, { withFileTypes: true });
        const subdirs = entries
          .filter((entry: { isDirectory: () => boolean }) => entry.isDirectory())
          .map((entry: { name: string }) => ({
            name: entry.name,
            path: join(basePath, entry.name),
          }))
          .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));

        directories.push({
          type,
          label: type.charAt(0).toUpperCase() + type.slice(1).replace('_', ' '),
          path: basePath,
          subdirectories: subdirs,
        });
      } catch (err) {
        console.error(`Error reading directory ${basePath}:`, err);
      }
    }

    return { directories };
  });

  // Move videos from public to local library
  fastify.post('/videos/move-to-local', async (request: FastifyRequest, reply: FastifyReply) => {
    const { publicMediaIds, destinationType, subdirectory } = request.body as {
      publicMediaIds: number[];
      destinationType: 'studios' | 'onlyfans' | 'gifs' | 'private';
      subdirectory?: string;
    };

    if (!Array.isArray(publicMediaIds) || publicMediaIds.length === 0) {
      return reply.status(400).send({ error: 'Public media IDs required' });
    }

    if (!destinationType || !LOCAL_LIBRARY_PATHS[destinationType]) {
      return reply.status(400).send({ error: 'Invalid destination type' });
    }

    // Build destination path with path traversal protection
    let destDir = LOCAL_LIBRARY_PATHS[destinationType];
    if (subdirectory) {
      const sanitized = sanitizeSubdirectory(destDir, subdirectory);
      if (!sanitized) {
        return reply.status(400).send({ error: 'Invalid subdirectory path' });
      }
      destDir = sanitized;
    }

    // Verify destination exists
    if (!existsSync(destDir)) {
      return reply.status(400).send({ error: `Destination directory does not exist: ${destDir}` });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Get all public media entries
    const mediaEntries = await db.select()
      .from(schema.publicMedia)
      .where(inArray(schema.publicMedia.id, publicMediaIds));

    if (mediaEntries.length === 0) {
      sendEvent({ type: 'error', message: 'No media entries found' });
      reply.raw.end();
      return;
    }

    sendEvent({ type: 'start', totalFiles: mediaEntries.length, destination: destDir });

    const results: Array<{
      id: number;
      filename: string;
      success: boolean;
      newPath?: string;
      videoId?: number;
      error?: string;
    }> = [];
    let completed = 0;

    for (const media of mediaEntries) {
      sendEvent({ type: 'progress', currentFile: media.filename, completed, total: mediaEntries.length });

      try {
        const newPath = join(destDir, media.filename);

        // Check if file already exists at destination
        if (existsSync(newPath)) {
          throw new Error(`File already exists at destination: ${newPath}`);
        }

        // Move physical file (copy then delete)
        await copyFile(media.path, newPath);

        // Get file stats for the video entry
        const fileStats = await stat(newPath);

        // Create entry in videos table with engagement stats preserved
        const [newVideo] = await db.insert(schema.videos).values({
          path: newPath,
          filename: media.filename,
          durationSeconds: media.durationSeconds,
          quality: media.quality,
          orientation: media.orientation,
          fileSize: fileStats.size,
          thumbnailPath: media.thumbnailPath, // Keep the same thumbnail
          createdAt: new Date(),
          isValid: true,
          // Preserve engagement stats
          publicViewCount: media.viewCount,
          publicUpvoteCount: media.upvoteCount,
          publicCommentCount: media.commentCount,
          publicFinishCount: media.finishCount,
          publicTotalWatchTime: media.totalWatchTime,
          movedFromPublicAt: new Date(),
        }).returning();

        // Delete original file after successful copy
        try {
          await unlink(media.path);
        } catch (unlinkErr) {
          console.warn(`Could not delete original file: ${media.path}`);
        }

        // Delete from publicMedia table (cascade handles upvotes/comments/views)
        await db.delete(schema.publicMedia)
          .where(eq(schema.publicMedia.id, media.id));

        results.push({
          id: media.id,
          filename: media.filename,
          success: true,
          newPath,
          videoId: newVideo.id,
        });
        completed++;
        sendEvent({
          type: 'file_complete',
          id: media.id,
          filename: media.filename,
          newPath,
          videoId: newVideo.id,
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ id: media.id, filename: media.filename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', id: media.id, filename: media.filename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // ==========================================
  // Playlist Management (Featured Playlists)
  // ==========================================

  // Get all public playlists (for featuring)
  fastify.get('/playlists', async (request) => {
    const limit = Math.min(parseInt((request.query as { limit?: string }).limit || '50'), 100);
    const offset = parseInt((request.query as { offset?: string }).offset || '0');
    const search = (request.query as { search?: string }).search || '';

    let query = db
      .select({
        id: schema.playlists.id,
        name: schema.playlists.name,
        description: schema.playlists.description,
        isPublic: schema.playlists.isPublic,
        videoCount: schema.playlists.videoCount,
        totalDurationSeconds: schema.playlists.totalDurationSeconds,
        viewCount: schema.playlists.viewCount,
        createdAt: schema.playlists.createdAt,
        userId: schema.playlists.userId,
        username: schema.users.username,
        userRole: schema.users.role,
      })
      .from(schema.playlists)
      .innerJoin(schema.users, eq(schema.playlists.userId, schema.users.id))
      .where(eq(schema.playlists.isPublic, true))
      .orderBy(desc(schema.playlists.viewCount))
      .limit(limit)
      .offset(offset);

    const playlists = await query;

    // Get featured status for each playlist
    const playlistIds = playlists.map(p => p.id);
    const featured = playlistIds.length > 0
      ? await db
          .select({ playlistId: schema.featuredPlaylists.playlistId, position: schema.featuredPlaylists.position })
          .from(schema.featuredPlaylists)
          .where(inArray(schema.featuredPlaylists.playlistId, playlistIds))
      : [];

    const featuredMap = new Map(featured.map(f => [f.playlistId, f.position]));

    const total = await db
      .select({ count: count() })
      .from(schema.playlists)
      .where(eq(schema.playlists.isPublic, true));

    return {
      data: playlists.map(p => ({
        id: p.id,
        name: p.name,
        description: p.description,
        isPublic: p.isPublic,
        videoCount: p.videoCount,
        totalDurationSeconds: p.totalDurationSeconds,
        viewCount: p.viewCount,
        createdAt: p.createdAt?.toISOString() || new Date().toISOString(),
        creator: {
          id: p.userId,
          username: p.username,
          role: p.userRole,
        },
        isFeatured: featuredMap.has(p.id),
        featuredPosition: featuredMap.get(p.id) ?? null,
      })),
      total: total[0]?.count || 0,
    };
  });

  // Get featured playlists
  fastify.get('/playlists/featured', async () => {
    const featured = await db
      .select({
        id: schema.featuredPlaylists.id,
        playlistId: schema.featuredPlaylists.playlistId,
        position: schema.featuredPlaylists.position,
        featuredAt: schema.featuredPlaylists.featuredAt,
        playlistName: schema.playlists.name,
        playlistDescription: schema.playlists.description,
        videoCount: schema.playlists.videoCount,
        totalDurationSeconds: schema.playlists.totalDurationSeconds,
        viewCount: schema.playlists.viewCount,
        userId: schema.playlists.userId,
        username: schema.users.username,
        userRole: schema.users.role,
      })
      .from(schema.featuredPlaylists)
      .innerJoin(schema.playlists, eq(schema.featuredPlaylists.playlistId, schema.playlists.id))
      .innerJoin(schema.users, eq(schema.playlists.userId, schema.users.id))
      .orderBy(asc(schema.featuredPlaylists.position));

    return {
      data: featured.map(f => ({
        id: f.id,
        playlistId: f.playlistId,
        position: f.position,
        featuredAt: f.featuredAt?.toISOString() || null,
        playlist: {
          id: f.playlistId,
          name: f.playlistName,
          description: f.playlistDescription,
          videoCount: f.videoCount,
          totalDurationSeconds: f.totalDurationSeconds,
          viewCount: f.viewCount,
          creator: {
            id: f.userId,
            username: f.username,
            role: f.userRole,
          },
        },
      })),
      total: featured.length,
    };
  });

  // Feature a playlist
  fastify.post('/playlists/:id/feature', async (request, reply) => {
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    // Check playlist exists and is public
    const playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, playlistId),
    });

    if (!playlist) {
      return reply.status(404).send({ error: 'Playlist not found' });
    }

    if (!playlist.isPublic) {
      return reply.status(400).send({ error: 'Only public playlists can be featured' });
    }

    // Check if already featured
    const existing = await db.query.featuredPlaylists.findFirst({
      where: eq(schema.featuredPlaylists.playlistId, playlistId),
    });

    if (existing) {
      return reply.status(400).send({ error: 'Playlist is already featured' });
    }

    // Get next position
    const maxPosition = await db
      .select({ max: sql<number>`coalesce(max(${schema.featuredPlaylists.position}), -1)` })
      .from(schema.featuredPlaylists);

    // Add to featured
    await db.insert(schema.featuredPlaylists).values({
      playlistId,
      position: (maxPosition[0]?.max || -1) + 1,
      featuredBy: request.user!.userId,
      featuredAt: new Date(),
    });

    return { success: true };
  });

  // Unfeature a playlist
  fastify.delete('/playlists/:id/feature', async (request, reply) => {
    const { id } = request.params as { id: string };
    const playlistId = parseInt(id);

    if (isNaN(playlistId)) {
      return reply.status(400).send({ error: 'Invalid playlist ID' });
    }

    await db.delete(schema.featuredPlaylists)
      .where(eq(schema.featuredPlaylists.playlistId, playlistId));

    return { success: true };
  });

  // Reorder featured playlists
  fastify.put('/playlists/featured/reorder', async (request, reply) => {
    const { items } = request.body as { items: { playlistId: number; position: number }[] };

    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ error: 'Items array required' });
    }

    // Update positions
    for (const item of items) {
      if (typeof item.playlistId !== 'number' || typeof item.position !== 'number') {
        continue;
      }
      await db.update(schema.featuredPlaylists)
        .set({ position: item.position })
        .where(eq(schema.featuredPlaylists.playlistId, item.playlistId));
    }

    return { success: true, updated: items.length };
  });

  // ==========================================
  // Content Reports Management
  // ==========================================

  // List content reports with filtering
  fastify.get('/reports', async (request, reply) => {
    const query = request.query as {
      status?: 'pending' | 'reviewed' | 'actioned' | 'dismissed' | 'all';
      reportType?: string;
      mediaId?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];
    if (query.status && query.status !== 'all') {
      conditions.push(eq(schema.contentReports.status, query.status));
    }
    if (query.reportType) {
      conditions.push(eq(schema.contentReports.reportType, query.reportType as any));
    }
    if (query.mediaId) {
      conditions.push(eq(schema.contentReports.mediaId, parseInt(query.mediaId)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const reports = await db.select({
      id: schema.contentReports.id,
      mediaId: schema.contentReports.mediaId,
      sessionId: schema.contentReports.sessionId,
      userId: schema.contentReports.userId,
      reportType: schema.contentReports.reportType,
      description: schema.contentReports.description,
      status: schema.contentReports.status,
      resolvedBy: schema.contentReports.resolvedBy,
      resolvedAt: schema.contentReports.resolvedAt,
      resolutionNotes: schema.contentReports.resolutionNotes,
      createdAt: schema.contentReports.createdAt,
      // Join media info
      mediaFilename: schema.publicMedia.filename,
      mediaCategory: schema.publicMedia.category,
      mediaThumbnailPath: schema.publicMedia.thumbnailPath,
      // Join reporter username if authenticated
      reporterUsername: schema.users.username,
    })
      .from(schema.contentReports)
      .leftJoin(schema.publicMedia, eq(schema.contentReports.mediaId, schema.publicMedia.id))
      .leftJoin(schema.users, eq(schema.contentReports.userId, schema.users.id))
      .where(where)
      .orderBy(desc(schema.contentReports.createdAt))
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db.select({ total: count() })
      .from(schema.contentReports)
      .where(where);

    return { data: reports, total, limit, offset };
  });

  // Get report statistics
  fastify.get('/reports/stats', async (request, reply) => {
    const [pending, reviewed, actioned, dismissed] = await Promise.all([
      db.select({ count: count() }).from(schema.contentReports).where(eq(schema.contentReports.status, 'pending')),
      db.select({ count: count() }).from(schema.contentReports).where(eq(schema.contentReports.status, 'reviewed')),
      db.select({ count: count() }).from(schema.contentReports).where(eq(schema.contentReports.status, 'actioned')),
      db.select({ count: count() }).from(schema.contentReports).where(eq(schema.contentReports.status, 'dismissed')),
    ]);

    // Get counts by report type for pending reports
    const byType = await db
      .select({
        reportType: schema.contentReports.reportType,
        count: count(),
      })
      .from(schema.contentReports)
      .where(eq(schema.contentReports.status, 'pending'))
      .groupBy(schema.contentReports.reportType);

    return {
      pending: pending[0].count,
      reviewed: reviewed[0].count,
      actioned: actioned[0].count,
      dismissed: dismissed[0].count,
      total: pending[0].count + reviewed[0].count + actioned[0].count + dismissed[0].count,
      byType: Object.fromEntries(byType.map(t => [t.reportType, t.count])),
    };
  });

  // Mark report as reviewed (needs further investigation)
  fastify.post('/reports/:id/review', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { notes } = request.body as { notes?: string };

    const report = await db.query.contentReports.findFirst({
      where: eq(schema.contentReports.id, parseInt(id)),
    });

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    await db.update(schema.contentReports)
      .set({
        status: 'reviewed',
        resolvedBy: request.user!.userId,
        resolvedAt: new Date(),
        resolutionNotes: notes || null,
      })
      .where(eq(schema.contentReports.id, parseInt(id)));

    return { success: true };
  });

  // Mark report as actioned (content was removed/modified)
  fastify.post('/reports/:id/action', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { notes, lockMedia } = request.body as { notes?: string; lockMedia?: boolean };

    const report = await db.query.contentReports.findFirst({
      where: eq(schema.contentReports.id, parseInt(id)),
    });

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    // Optionally lock the reported media
    if (lockMedia) {
      await db.update(schema.publicMedia)
        .set({
          isLocked: true,
          lockedAt: new Date(),
          lockedBy: request.user!.userId,
        })
        .where(eq(schema.publicMedia.id, report.mediaId));
    }

    await db.update(schema.contentReports)
      .set({
        status: 'actioned',
        resolvedBy: request.user!.userId,
        resolvedAt: new Date(),
        resolutionNotes: notes || null,
      })
      .where(eq(schema.contentReports.id, parseInt(id)));

    return { success: true, mediaLocked: lockMedia || false };
  });

  // Dismiss report (false positive/not actionable)
  fastify.post('/reports/:id/dismiss', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { notes } = request.body as { notes?: string };

    const report = await db.query.contentReports.findFirst({
      where: eq(schema.contentReports.id, parseInt(id)),
    });

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    await db.update(schema.contentReports)
      .set({
        status: 'dismissed',
        resolvedBy: request.user!.userId,
        resolvedAt: new Date(),
        resolutionNotes: notes || null,
      })
      .where(eq(schema.contentReports.id, parseInt(id)));

    return { success: true };
  });

  // Ban reporter for malicious/false reports
  fastify.post('/reports/:id/ban-reporter', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { reason, duration } = request.body as { reason?: string; duration?: number };

    const report = await db.query.contentReports.findFirst({
      where: eq(schema.contentReports.id, parseInt(id)),
    });

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    // If the reporter was an authenticated user, ban them
    if (report.userId) {
      await db.update(schema.users)
        .set({ status: 'banned' })
        .where(eq(schema.users.id, report.userId));

      // Mark report as actioned
      await db.update(schema.contentReports)
        .set({
          status: 'actioned',
          resolvedBy: request.user!.userId,
          resolvedAt: new Date(),
          resolutionNotes: `Reporter banned: ${reason || 'Malicious report'}`,
        })
        .where(eq(schema.contentReports.id, parseInt(id)));

      return { success: true, bannedUser: true, bannedSession: false };
    }

    // If the reporter was anonymous, ban the session
    if (report.sessionId) {
      const expiresAt = duration ? new Date(Date.now() + duration * 1000) : null;

      await db.insert(schema.sessionBans).values({
        sessionId: report.sessionId,
        reason: reason || 'Malicious report',
        bannedBy: request.user!.userId,
        expiresAt,
        createdAt: new Date(),
      }).onConflictDoUpdate({
        target: schema.sessionBans.sessionId,
        set: {
          reason: reason || 'Malicious report',
          bannedBy: request.user!.userId,
          expiresAt,
          createdAt: new Date(),
        },
      });

      // Mark report as actioned
      await db.update(schema.contentReports)
        .set({
          status: 'actioned',
          resolvedBy: request.user!.userId,
          resolvedAt: new Date(),
          resolutionNotes: `Session banned: ${reason || 'Malicious report'}`,
        })
        .where(eq(schema.contentReports.id, parseInt(id)));

      return { success: true, bannedUser: false, bannedSession: true };
    }

    return reply.status(400).send({ error: 'No reporter to ban' });
  });

  // Bulk dismiss reports for a media item
  fastify.post('/reports/bulk-dismiss', async (request, reply) => {
    const { mediaId, notes } = request.body as { mediaId: number; notes?: string };

    if (!mediaId) {
      return reply.status(400).send({ error: 'Media ID required' });
    }

    await db.update(schema.contentReports)
      .set({
        status: 'dismissed',
        resolvedBy: request.user!.userId,
        resolvedAt: new Date(),
        resolutionNotes: notes || 'Bulk dismissed',
      })
      .where(and(
        eq(schema.contentReports.mediaId, mediaId),
        eq(schema.contentReports.status, 'pending')
      ));

    return { success: true };
  });

  // ==========================================
  // Upload Inbox Management
  // ==========================================

  const CURATED_DIR_UPLOADS = process.env.CURATED_DIR || '/media/public/curated';
  const THUMBNAILS_DIR_UPLOADS = process.env.DATA_DIR
    ? join(process.env.DATA_DIR, 'thumbnails')
    : '/app/data/thumbnails';

  // List pending uploads (inbox)
  fastify.get('/uploads/inbox', async (request: FastifyRequest) => {
    const query = request.query as {
      status?: 'pending' | 'approved' | 'rejected';
      userId?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];
    if (query.status) {
      conditions.push(eq(schema.userUploads.status, query.status));
    }
    if (query.userId) {
      conditions.push(eq(schema.userUploads.userId, parseInt(query.userId)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const uploads = await db.query.userUploads.findMany({
      where,
      orderBy: [desc(schema.userUploads.createdAt)],
      limit,
      offset,
    });

    // Get user info for each upload
    const userIds = [...new Set(uploads.map((u: { userId: number }) => u.userId))];
    const users = userIds.length > 0
      ? await db.query.users.findMany({
          where: inArray(schema.users.id, userIds),
          columns: { id: true, username: true },
        })
      : [];
    const userMap = new Map(users.map((u: { id: number; username: string }) => [u.id, u.username]));

    const [{ total }] = await db
      .select({ total: count() })
      .from(schema.userUploads)
      .where(where);

    // Get suggested tags for all uploads
    const uploadIds = uploads.map((u: { id: number }) => u.id);
    const suggestedTags = uploadIds.length > 0
      ? await db
          .select({
            uploadId: schema.userUploadSuggestedTags.uploadId,
            tagId: schema.tags.id,
            tagName: schema.tags.name,
            categoryName: schema.tagCategories.name,
          })
          .from(schema.userUploadSuggestedTags)
          .innerJoin(schema.tags, eq(schema.userUploadSuggestedTags.tagId, schema.tags.id))
          .innerJoin(schema.tagCategories, eq(schema.tags.categoryId, schema.tagCategories.id))
          .where(inArray(schema.userUploadSuggestedTags.uploadId, uploadIds))
      : [];

    // Group suggested tags by upload ID
    const tagsByUpload = new Map<number, Array<{ tagId: number; tagName: string; categoryName: string }>>();
    for (const st of suggestedTags) {
      if (!tagsByUpload.has(st.uploadId)) {
        tagsByUpload.set(st.uploadId, []);
      }
      tagsByUpload.get(st.uploadId)!.push({
        tagId: st.tagId,
        tagName: st.tagName,
        categoryName: st.categoryName,
      });
    }

    return {
      data: uploads.map((u: schema.UserUpload) => ({
        id: u.id,
        userId: u.userId,
        username: userMap.get(u.userId) || 'Unknown',
        filename: u.filename,
        originalFilename: u.originalFilename,
        durationSeconds: u.durationSeconds,
        quality: u.quality,
        orientation: u.orientation,
        fileSize: u.fileSize,
        thumbnailPath: u.thumbnailPath ? `/inbox/${u.userId}/${basename(u.thumbnailPath)}` : null,
        status: u.status,
        reviewedBy: u.reviewedBy,
        reviewedAt: u.reviewedAt,
        reviewNotes: u.reviewNotes,
        createdAt: u.createdAt,
        suggestedTags: tagsByUpload.get(u.id) || [],
      })),
      total,
      limit,
      offset,
    };
  });

  // Get upload inbox statistics
  fastify.get('/uploads/stats', async () => {
    const [pending] = await db
      .select({ count: count() })
      .from(schema.userUploads)
      .where(eq(schema.userUploads.status, 'pending'));

    const [approved] = await db
      .select({ count: count() })
      .from(schema.userUploads)
      .where(eq(schema.userUploads.status, 'approved'));

    const [rejected] = await db
      .select({ count: count() })
      .from(schema.userUploads)
      .where(eq(schema.userUploads.status, 'rejected'));

    const [trustedUsers] = await db
      .select({ count: count() })
      .from(schema.users)
      .where(eq(schema.users.isTrusted, true));

    return {
      pending: pending.count,
      approved: approved.count,
      rejected: rejected.count,
      trustedUsers: trustedUsers.count,
    };
  });

  // Approve an upload
  fastify.post('/uploads/:id/approve', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { tagIds } = request.body as { tagIds?: number[] } || {};
    const uploadId = parseInt(id);
    const adminUserId = request.user!.userId;

    const upload = await db.query.userUploads.findFirst({
      where: eq(schema.userUploads.id, uploadId),
    });

    if (!upload) {
      return reply.status(404).send({ error: 'Upload not found' });
    }

    if (upload.status !== 'pending') {
      return reply.status(400).send({ error: 'Upload is not pending' });
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, upload.userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Find or create user's playlist
    let playlist = user.defaultPlaylistId
      ? await db.query.playlists.findFirst({
          where: eq(schema.playlists.id, user.defaultPlaylistId),
        })
      : null;

    if (!playlist) {
      // Create playlist for user
      const playlistName = `${user.username}'s Uploads`;
      const [newPlaylist] = await db.insert(schema.playlists).values({
        userId: upload.userId,
        name: playlistName,
        description: `Videos uploaded by ${user.username}`,
        isPublic: true,
        createdAt: new Date(),
      }).returning();

      playlist = newPlaylist;

      // Update user's default playlist
      await db.update(schema.users)
        .set({ defaultPlaylistId: playlist.id })
        .where(eq(schema.users.id, upload.userId));
    }

    // Move file to curated directory
    const newFilename = upload.originalFilename || upload.filename;
    const newPath = join(CURATED_DIR_UPLOADS, newFilename);

    try {
      // Copy the file
      await copyFile(upload.path, newPath);

      // Move thumbnail
      let newThumbnailPath: string | null = null;
      if (upload.thumbnailPath) {
        const thumbFilename = basename(upload.thumbnailPath);
        newThumbnailPath = join(THUMBNAILS_DIR_UPLOADS, thumbFilename);
        await copyFile(upload.thumbnailPath, newThumbnailPath);
      }

      // Create public media entry
      const [publicMedia] = await db.insert(schema.publicMedia).values({
        path: newPath,
        filename: newFilename,
        category: 'curated',
        durationSeconds: upload.durationSeconds,
        quality: upload.quality,
        orientation: upload.orientation,
        thumbnailPath: newThumbnailPath,
        createdAt: new Date(),
      }).returning();

      // Auto-tag with performers from digest (if any)
      try {
        await autoTagPublicMediaWithPerformers(publicMedia.id, upload.path);
      } catch (tagErr) {
        console.warn(`Auto-tagging performers failed:`, tagErr);
      }

      // Save tags to public media if provided
      if (tagIds && tagIds.length > 0) {
        // Validate tag IDs exist
        const existingTags = await db.select({ id: schema.tags.id })
          .from(schema.tags)
          .where(inArray(schema.tags.id, tagIds));

        const validTagIds = existingTags.map(t => t.id);

        if (validTagIds.length > 0) {
          await db.insert(schema.publicMediaTags).values(
            validTagIds.map(tagId => ({
              mediaId: publicMedia.id,
              tagId,
              addedAt: new Date(),
            }))
          );
        }
      }

      // Add to user's playlist
      const [maxPosition] = await db
        .select({ maxPos: count() })
        .from(schema.playlistVideos)
        .where(eq(schema.playlistVideos.playlistId, playlist.id));

      await db.insert(schema.playlistVideos).values({
        playlistId: playlist.id,
        mediaId: publicMedia.id,
        position: maxPosition.maxPos,
        addedAt: new Date(),
      });

      // Update playlist video count
      await db.update(schema.playlists)
        .set({
          videoCount: (playlist.videoCount || 0) + 1,
          totalDurationSeconds: (playlist.totalDurationSeconds || 0) + (upload.durationSeconds || 0),
          updatedAt: new Date(),
        })
        .where(eq(schema.playlists.id, playlist.id));

      // Update upload record
      await db.update(schema.userUploads)
        .set({
          status: 'approved',
          reviewedBy: adminUserId,
          reviewedAt: new Date(),
          publicMediaId: publicMedia.id,
        })
        .where(eq(schema.userUploads.id, uploadId));

      // Clean up original files
      try {
        await unlink(upload.path);
        if (upload.thumbnailPath) {
          await unlink(upload.thumbnailPath);
        }
      } catch {
        // Ignore cleanup errors
      }

      // Notify user their upload was approved
      notifyUploadApproved(
        upload.userId,
        uploadId,
        upload.originalFilename || upload.filename,
        publicMedia.id
      );

      return {
        success: true,
        publicMediaId: publicMedia.id,
        playlistId: playlist.id,
      };
    } catch (err) {
      fastify.log.error('Failed to approve upload:', err);
      return reply.status(500).send({ error: 'Failed to approve upload' });
    }
  });

  // Reject an upload
  fastify.post('/uploads/:id/reject', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { notes } = request.body as { notes?: string };
    const uploadId = parseInt(id);
    const adminUserId = request.user!.userId;

    const upload = await db.query.userUploads.findFirst({
      where: eq(schema.userUploads.id, uploadId),
    });

    if (!upload) {
      return reply.status(404).send({ error: 'Upload not found' });
    }

    if (upload.status !== 'pending') {
      return reply.status(400).send({ error: 'Upload is not pending' });
    }

    // Update upload record
    await db.update(schema.userUploads)
      .set({
        status: 'rejected',
        reviewedBy: adminUserId,
        reviewedAt: new Date(),
        reviewNotes: notes || 'Rejected by admin',
      })
      .where(eq(schema.userUploads.id, uploadId));

    // Optionally delete the files (keep them for potential appeals)
    // For now we'll keep them

    // Notify user their upload was rejected
    notifyUploadRejected(
      upload.userId,
      uploadId,
      upload.originalFilename || upload.filename,
      notes
    );

    return { success: true };
  });

  // Delete an upload entirely
  fastify.delete('/uploads/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const uploadId = parseInt(id);

    const upload = await db.query.userUploads.findFirst({
      where: eq(schema.userUploads.id, uploadId),
    });

    if (!upload) {
      return reply.status(404).send({ error: 'Upload not found' });
    }

    // Delete files
    try {
      await unlink(upload.path);
      if (upload.thumbnailPath) {
        await unlink(upload.thumbnailPath);
      }
    } catch {
      // Files may already be deleted
    }

    // Delete database record
    await db.delete(schema.userUploads).where(eq(schema.userUploads.id, uploadId));

    return { success: true };
  });

  // ==========================================
  // File Inbox Management (local/inbox directory)
  // ==========================================

  // Helper to determine quality from resolution
  const getQualityFromResolution = (width: number, height: number): string => {
    const maxDim = Math.max(width, height);
    if (maxDim >= 2160) return '4K';
    if (maxDim >= 1440) return '1440p';
    if (maxDim >= 1080) return '1080p';
    if (maxDim >= 720) return '720p';
    if (maxDim >= 480) return '480p';
    return 'SD';
  };

  // List files and folders in inbox directory with metadata
  fastify.get('/inbox/files', async (request, reply) => {
    const query = request.query as {
      orientation?: 'H' | 'V';
      quality?: string;
      duration?: 'short' | 'medium' | 'long' | 'verylong';
      sort?: 'date' | 'name' | 'size' | 'duration';
      order?: 'asc' | 'desc';
    };

    try {
      // Check if inbox directory exists
      if (!existsSync(INBOX_PATH)) {
        return { files: [], folders: [], total: 0, folderCount: 0 };
      }

      // Read directory
      const entries = readdirSync(INBOX_PATH, { withFileTypes: true });

      // Collect video files
      const videoFiles = entries
        .filter((entry: { isFile: () => boolean; name: string }) =>
          entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)
        )
        .map((entry: { name: string }) => entry.name);

      // Collect directories (excluding hidden ones)
      const directories = entries
        .filter((entry: { isDirectory: () => boolean; name: string }) =>
          entry.isDirectory() && !entry.name.startsWith('.')
        )
        .map((entry: { name: string }) => entry.name);

      // Get metadata for each file
      const filesWithMetadata = await Promise.all(
        videoFiles.map(async (filename: string) => {
          const filePath = join(INBOX_PATH, filename);
          try {
            const fileStats = await stat(filePath);
            const metadata = await getVideoMetadata(filePath);

            const orientation = metadata.width > metadata.height ? 'H' : 'V';
            const quality = getQualityFromResolution(metadata.width, metadata.height);

            return {
              filename,
              path: filePath,
              size: fileStats.size,
              duration: metadata.duration,
              quality,
              orientation,
              codec: metadata.codec || 'unknown',
              resolution: { width: metadata.width, height: metadata.height },
              dateAdded: fileStats.mtime.toISOString(),
              thumbnailUrl: `/api/admin/inbox/thumbnail/${encodeURIComponent(filename)}`,
            };
          } catch (err) {
            console.error(`Error getting metadata for ${filename}:`, err);
            return null;
          }
        })
      );

      // Get metadata for each folder
      const foldersWithMetadata = await Promise.all(
        directories.map(async (folderName: string) => {
          const folderPath = join(INBOX_PATH, folderName);
          try {
            const folderStats = await stat(folderPath);

            // Try to get folder record from database
            const folderRecord = await db.query.digestOutputFolders.findFirst({
              where: eq(schema.digestOutputFolders.folderPath, folderPath),
            });

            // Count files in folder (including clips subdirectory)
            let fileCount = 0;
            let totalSize = 0;

            const countFilesRecursively = async (dirPath: string): Promise<void> => {
              try {
                const dirEntries = readdirSync(dirPath, { withFileTypes: true });
                for (const entry of dirEntries) {
                  const entryPath = join(dirPath, entry.name);
                  if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
                    fileCount++;
                    const entryStats = await stat(entryPath);
                    totalSize += entryStats.size;
                  } else if (entry.isDirectory()) {
                    await countFilesRecursively(entryPath);
                  }
                }
              } catch {
                // Ignore errors
              }
            };

            await countFilesRecursively(folderPath);

            // Determine source label
            let source: string | undefined;
            if (folderRecord) {
              source = `Digest #${folderRecord.digestId}`;
            } else if (folderName.startsWith('Digest - ')) {
              source = 'Digest';
            }

            return {
              name: folderName,
              path: folderPath,
              fileCount,
              totalSize: folderRecord?.totalSize || totalSize,
              createdAt: folderRecord?.createdAt?.toISOString() || folderStats.mtime.toISOString(),
              digestId: folderRecord?.digestId,
              source,
            };
          } catch (err) {
            console.error(`Error getting metadata for folder ${folderName}:`, err);
            return null;
          }
        })
      );

      // Filter out failed entries
      let files = filesWithMetadata.filter((f): f is NonNullable<typeof f> => f !== null);
      let folders = foldersWithMetadata.filter((f): f is NonNullable<typeof f> => f !== null);

      // Get digest status for files that have a matching video in the library
      const filenames = files.map(f => f.filename);
      const videosWithDigest = filenames.length > 0
        ? await db.select({
            filename: schema.videos.filename,
            digestId: schema.videoDigests.id,
            digestStatus: schema.videoDigests.status,
          })
          .from(schema.videos)
          .innerJoin(schema.videoDigests, eq(schema.videoDigests.videoId, schema.videos.id))
          .where(inArray(schema.videos.filename, filenames))
          .orderBy(desc(schema.videoDigests.createdAt))
        : [];

      // Build map of filename -> latest digest info
      const digestMap = new Map<string, { digestId: number; digestStatus: string }>();
      for (const entry of videosWithDigest) {
        if (!digestMap.has(entry.filename)) {
          digestMap.set(entry.filename, {
            digestId: entry.digestId,
            digestStatus: entry.digestStatus,
          });
        }
      }

      // Add digest info to files
      files = files.map(f => ({
        ...f,
        digestId: digestMap.get(f.filename)?.digestId ?? null,
        digestStatus: digestMap.get(f.filename)?.digestStatus ?? null,
      }));

      // Apply filters to files
      if (query.orientation) {
        files = files.filter(f => f.orientation === query.orientation);
      }
      if (query.quality) {
        files = files.filter(f => f.quality === query.quality);
      }
      if (query.duration) {
        files = files.filter(f => {
          const mins = f.duration / 60;
          switch (query.duration) {
            case 'short': return mins < 5;
            case 'medium': return mins >= 5 && mins < 15;
            case 'long': return mins >= 15 && mins < 30;
            case 'verylong': return mins >= 30;
            default: return true;
          }
        });
      }

      // Apply sorting to files
      const sortOrder = query.order === 'asc' ? 1 : -1;
      switch (query.sort) {
        case 'name':
          files.sort((a, b) => sortOrder * a.filename.localeCompare(b.filename));
          break;
        case 'size':
          files.sort((a, b) => sortOrder * (a.size - b.size));
          break;
        case 'duration':
          files.sort((a, b) => sortOrder * (a.duration - b.duration));
          break;
        case 'date':
        default:
          files.sort((a, b) => sortOrder * (new Date(a.dateAdded).getTime() - new Date(b.dateAdded).getTime()));
      }

      // Sort folders by date (newest first)
      folders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      return { files, folders, total: files.length, folderCount: folders.length };
    } catch (err) {
      console.error('Error reading inbox directory:', err);
      return reply.status(500).send({ error: 'Failed to read inbox directory' });
    }
  });

  // Generate/serve thumbnail for inbox file (token query param is handled by adminMiddleware)
  fastify.get('/inbox/thumbnail/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const decodedFilename = decodeURIComponent(filename);
    const filePath = join(INBOX_PATH, decodedFilename);

    // Security check - prevent path traversal
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    // Generate thumbnail filename based on video filename
    const thumbFilename = `inbox_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
    const thumbPath = join(THUMBNAILS_DIR, thumbFilename);

    try {
      // Generate thumbnail if it doesn't exist
      if (!existsSync(thumbPath)) {
        const metadata = await getVideoMetadata(filePath);
        await generateThumbnail(filePath, thumbPath, metadata.duration);
      }

      // Serve the thumbnail
      reply.header('Content-Type', 'image/jpeg');
      reply.header('Cache-Control', 'public, max-age=3600');
      return reply.send(createReadStream(thumbPath));
    } catch (err) {
      console.error('Error generating thumbnail:', err);
      return reply.status(500).send({ error: 'Failed to generate thumbnail' });
    }
  });

  // Stream video from inbox for preview (token query param is handled by adminMiddleware)
  fastify.get('/inbox/video/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const decodedFilename = decodeURIComponent(filename);
    const filePath = join(INBOX_PATH, decodedFilename);

    // Security check - prevent path traversal
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    try {
      const fileStats = await stat(filePath);
      const range = request.headers.range;

      // Determine content type
      const ext = filePath.split('.').pop()?.toLowerCase();
      const mimeTypes: Record<string, string> = {
        mp4: 'video/mp4',
        mkv: 'video/x-matroska',
        avi: 'video/x-msvideo',
        mov: 'video/quicktime',
        webm: 'video/webm',
      };
      const contentType = mimeTypes[ext || 'mp4'] || 'video/mp4';

      if (range) {
        // Handle range request for seeking
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileStats.size - 1;
        const chunkSize = end - start + 1;

        reply.raw.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileStats.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
        });

        const stream = createReadStream(filePath, { start, end });
        return reply.send(stream);
      } else {
        reply.header('Content-Type', contentType);
        reply.header('Content-Length', fileStats.size);
        reply.header('Accept-Ranges', 'bytes');
        return reply.send(createReadStream(filePath));
      }
    } catch (err) {
      console.error('Error streaming video:', err);
      return reply.status(500).send({ error: 'Failed to stream video' });
    }
  });

  // Import inbox file to videos table (for digest processing)
  // POST /api/admin/inbox/import-to-library
  fastify.post('/inbox/import-to-library', async (request, reply) => {
    const { filename, subfolder } = request.body as { filename: string; subfolder?: string };

    if (!filename || typeof filename !== 'string') {
      return reply.status(400).send({ error: 'Filename is required' });
    }

    // Build file path (handle subfolder if provided)
    const filePath = subfolder
      ? join(INBOX_PATH, subfolder, filename)
      : join(INBOX_PATH, filename);

    // Security check - prevent path traversal
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found in inbox' });
    }

    try {
      // Check if video already exists in database with this path
      const existingVideo = await db.query.videos.findFirst({
        where: eq(schema.videos.path, filePath),
      });

      if (existingVideo) {
        // Already imported - return existing video
        return {
          videoId: existingVideo.id,
          alreadyExists: true,
          message: 'Video already imported to library',
        };
      }

      // Get video metadata
      const fileStats = await stat(filePath);
      const metadata = await getVideoMetadata(filePath);
      const orientation = metadata.width > metadata.height ? 'H' : 'V';
      const quality = getQualityFromResolution(metadata.width, metadata.height);

      // Create video record
      const [newVideo] = await db.insert(schema.videos).values({
        path: filePath,
        filename: filename,
        durationSeconds: Math.round(metadata.duration),
        quality,
        orientation,
        hasAudio: metadata.hasAudio,
        fileSize: fileStats.size,
        isValid: true,
        createdAt: new Date(),
      }).returning();

      return {
        videoId: newVideo.id,
        alreadyExists: false,
        message: 'Video imported to library',
      };
    } catch (err) {
      console.error('Error importing inbox file to library:', err);
      return reply.status(500).send({ error: 'Failed to import file to library' });
    }
  });

  // Copy library video to inbox (for digest processing)
  // POST /api/admin/library/copy-to-inbox
  fastify.post('/library/copy-to-inbox', async (request, reply) => {
    const { videoId } = request.body as { videoId: number };

    if (!videoId || typeof videoId !== 'number') {
      return reply.status(400).send({ error: 'Video ID is required' });
    }

    try {
      // Get the video from database
      const video = await db.query.videos.findFirst({
        where: eq(schema.videos.id, videoId),
      });

      if (!video) {
        return reply.status(404).send({ error: 'Video not found' });
      }

      const sourcePath = video.path;

      // Check if source file exists
      if (!existsSync(sourcePath)) {
        return reply.status(404).send({ error: 'Video file not found on disk' });
      }

      // Check if file is already in inbox
      if (sourcePath.startsWith(INBOX_PATH)) {
        return {
          videoId: video.id,
          inboxPath: sourcePath,
          alreadyInInbox: true,
          message: 'Video is already in inbox',
        };
      }

      // Determine destination path in inbox
      const filename = basename(sourcePath);
      let destPath = join(INBOX_PATH, filename);

      // Handle filename collision by adding timestamp
      if (existsSync(destPath)) {
        const ext = filename.substring(filename.lastIndexOf('.'));
        const baseName = filename.substring(0, filename.lastIndexOf('.'));
        const timestamp = Date.now();
        destPath = join(INBOX_PATH, `${baseName}_${timestamp}${ext}`);
      }

      // Copy the file to inbox
      await copyFile(sourcePath, destPath);

      // Get metadata for the copied file
      const fileStats = await stat(destPath);
      const metadata = await getVideoMetadata(destPath);
      const orientation = metadata.width > metadata.height ? 'H' : 'V';
      const quality = getQualityFromResolution(metadata.width, metadata.height);

      // Create a new video record for the inbox copy
      const [newVideo] = await db.insert(schema.videos).values({
        path: destPath,
        filename: basename(destPath),
        studio: video.studio,
        performer: video.performer,
        title: video.title,
        durationSeconds: Math.round(metadata.duration),
        quality,
        orientation,
        hasAudio: metadata.hasAudio,
        fileSize: fileStats.size,
        isValid: true,
        createdAt: new Date(),
      }).returning();

      return {
        videoId: newVideo.id,
        originalVideoId: video.id,
        inboxPath: destPath,
        alreadyInInbox: false,
        message: 'Video copied to inbox',
      };
    } catch (err) {
      console.error('Error copying video to inbox:', err);
      return reply.status(500).send({ error: 'Failed to copy video to inbox' });
    }
  });

  // Rename file in inbox
  fastify.post('/inbox/files/:filename/rename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const { newFilename } = request.body as { newFilename: string };
    const decodedFilename = decodeURIComponent(filename);

    if (!newFilename || typeof newFilename !== 'string') {
      return reply.status(400).send({ error: 'New filename is required' });
    }

    const oldPath = join(INBOX_PATH, decodedFilename);
    const newPath = join(INBOX_PATH, newFilename);

    // Security check - prevent path traversal
    if (!oldPath.startsWith(INBOX_PATH) || !newPath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(oldPath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    if (existsSync(newPath)) {
      return reply.status(400).send({ error: 'A file with that name already exists' });
    }

    try {
      await rename(oldPath, newPath);

      // Also rename thumbnail if it exists
      const oldThumbFilename = `inbox_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
      const newThumbFilename = `inbox_${newFilename.replace(/\.[^.]+$/, '')}.jpg`;
      const oldThumbPath = join(THUMBNAILS_DIR, oldThumbFilename);
      const newThumbPath = join(THUMBNAILS_DIR, newThumbFilename);

      if (existsSync(oldThumbPath)) {
        await rename(oldThumbPath, newThumbPath);
      }

      return { success: true, newFilename };
    } catch (err) {
      console.error('Error renaming file:', err);
      return reply.status(500).send({ error: 'Failed to rename file' });
    }
  });

  // Delete file from inbox
  fastify.delete('/inbox/files/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const decodedFilename = decodeURIComponent(filename);
    const filePath = join(INBOX_PATH, decodedFilename);

    // Security check - prevent path traversal
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    try {
      await unlink(filePath);

      // Also delete thumbnail if it exists
      const thumbFilename = `inbox_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
      const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
      if (existsSync(thumbPath)) {
        await unlink(thumbPath);
      }

      return { success: true };
    } catch (err) {
      console.error('Error deleting file:', err);
      return reply.status(500).send({ error: 'Failed to delete file' });
    }
  });

  // ==========================================
  // Inbox Folder Operations
  // ==========================================

  // List files within a specific folder (with pagination and lazy loading)
  // Returns basic file info immediately - use /metadata endpoint for video details
  fastify.get('/inbox/folders/:folderName/files', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const query = request.query as {
      page?: string;
      limit?: string;
    };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Pagination params
    const page = Math.max(1, parseInt(query.page || '1'));
    const limit = Math.min(100, Math.max(1, parseInt(query.limit || '50')));

    // Security check - prevent path traversal
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    try {
      // Basic file info type (without heavy metadata)
      interface BasicFileInfo {
        filename: string;
        path: string;
        size: number;
        dateAdded: string;
        thumbnailUrl: string;
        subfolder?: string;
      }

      const allFiles: BasicFileInfo[] = [];

      // Recursively collect video files from folder and subfolders (fast - no ffprobe)
      const collectFiles = (dirPath: string, subfolder?: string): void => {
        const entries = readdirSync(dirPath, { withFileTypes: true });

        for (const entry of entries) {
          const entryPath = join(dirPath, entry.name);

          if (entry.isDirectory()) {
            // Recurse into subdirectory
            collectFiles(entryPath, entry.name);
          } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
            try {
              const fileStats = statSync(entryPath);
              allFiles.push({
                filename: entry.name,
                path: entryPath,
                size: fileStats.size,
                dateAdded: fileStats.mtime.toISOString(),
                thumbnailUrl: `/api/admin/inbox/folders/${encodeURIComponent(decodedFolderName)}/thumbnail/${encodeURIComponent(entry.name)}${subfolder ? `?subfolder=${encodeURIComponent(subfolder)}` : ''}`,
                subfolder,
              });
            } catch (err) {
              console.error(`Error getting file stats for ${entryPath}:`, err);
            }
          }
        }
      };

      collectFiles(folderPath);

      // Sort by subfolder (clips first), then by filename
      allFiles.sort((a, b) => {
        if (a.subfolder && !b.subfolder) return -1;
        if (!a.subfolder && b.subfolder) return 1;
        return a.filename.localeCompare(b.filename);
      });

      // Apply pagination
      const total = allFiles.length;
      const totalPages = Math.ceil(total / limit);
      const offset = (page - 1) * limit;
      const paginatedFiles = allFiles.slice(offset, offset + limit);

      return {
        files: paginatedFiles,
        total,
        page,
        limit,
        totalPages,
        folderName: decodedFolderName,
      };
    } catch (err) {
      console.error('Error listing folder contents:', err);
      return reply.status(500).send({ error: 'Failed to list folder contents' });
    }
  });

  // Batch fetch metadata for multiple files (with parallel processing)
  // This allows lazy loading of video metadata after initial file list loads
  fastify.post('/inbox/folders/:folderName/files/metadata', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { files } = request.body as {
      files: Array<{ filename: string; subfolder?: string }>;
    };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    if (!files || !Array.isArray(files) || files.length === 0) {
      return reply.status(400).send({ error: 'No files specified' });
    }

    // Limit batch size to prevent overload
    const maxBatchSize = 20;
    const filesToProcess = files.slice(0, maxBatchSize);

    try {
      // Process files in parallel with concurrency limit
      const concurrencyLimit = 5;
      const results: Array<{
        filename: string;
        subfolder?: string;
        duration?: number;
        quality?: string;
        orientation?: 'H' | 'V';
        resolution?: { width: number; height: number };
        error?: string;
      }> = [];

      // Process in batches of concurrencyLimit
      for (let i = 0; i < filesToProcess.length; i += concurrencyLimit) {
        const batch = filesToProcess.slice(i, i + concurrencyLimit);
        const batchResults = await Promise.all(
          batch.map(async (file) => {
            const filePath = file.subfolder
              ? join(folderPath, file.subfolder, file.filename)
              : join(folderPath, file.filename);

            // Security check for each file
            if (!filePath.startsWith(INBOX_PATH)) {
              return { filename: file.filename, subfolder: file.subfolder, error: 'Invalid path' };
            }

            if (!existsSync(filePath)) {
              return { filename: file.filename, subfolder: file.subfolder, error: 'File not found' };
            }

            try {
              const metadata = await getVideoMetadata(filePath);
              const orientation = metadata.width > metadata.height ? 'H' : 'V';
              const quality = getQualityFromResolution(metadata.width, metadata.height);

              return {
                filename: file.filename,
                subfolder: file.subfolder,
                duration: metadata.duration,
                quality,
                orientation,
                resolution: { width: metadata.width, height: metadata.height },
              };
            } catch (err) {
              console.error(`Error getting metadata for ${filePath}:`, err);
              return { filename: file.filename, subfolder: file.subfolder, error: 'Failed to get metadata' };
            }
          })
        );
        results.push(...batchResults);
      }

      return { metadata: results };
    } catch (err) {
      console.error('Error fetching batch metadata:', err);
      return reply.status(500).send({ error: 'Failed to fetch metadata' });
    }
  });

  // Serve thumbnail for a file within a folder
  fastify.get('/inbox/folders/:folderName/thumbnail/:filename', async (request, reply) => {
    const { folderName, filename } = request.params as { folderName: string; filename: string };
    const query = request.query as { subfolder?: string };

    const decodedFolderName = decodeURIComponent(folderName);
    const decodedFilename = decodeURIComponent(filename);

    let filePath = join(INBOX_PATH, decodedFolderName, decodedFilename);
    if (query.subfolder) {
      filePath = join(INBOX_PATH, decodedFolderName, query.subfolder, decodedFilename);
    }

    // Security check
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid path' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    // Generate unique thumbnail filename
    const thumbFilename = `inbox_folder_${decodedFolderName.replace(/[^a-zA-Z0-9]/g, '_')}_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
    const thumbPath = join(THUMBNAILS_DIR, thumbFilename);

    try {
      if (!existsSync(thumbPath)) {
        const metadata = await getVideoMetadata(filePath);
        await generateThumbnail(filePath, thumbPath, metadata.duration);
      }

      reply.header('Content-Type', 'image/jpeg');
      reply.header('Cache-Control', 'public, max-age=3600');
      return reply.send(createReadStream(thumbPath));
    } catch (err) {
      console.error('Error generating thumbnail:', err);
      return reply.status(500).send({ error: 'Failed to generate thumbnail' });
    }
  });

  // Stream video from folder for preview
  fastify.get('/inbox/folders/:folderName/video/:filename', async (request, reply) => {
    const { folderName, filename } = request.params as { folderName: string; filename: string };
    const query = request.query as { subfolder?: string };

    const decodedFolderName = decodeURIComponent(folderName);
    const decodedFilename = decodeURIComponent(filename);

    let filePath = join(INBOX_PATH, decodedFolderName, decodedFilename);
    if (query.subfolder) {
      filePath = join(INBOX_PATH, decodedFolderName, query.subfolder, decodedFilename);
    }

    // Security check
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid path' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    try {
      const fileStats = await stat(filePath);
      const range = request.headers.range;

      const ext = filePath.split('.').pop()?.toLowerCase();
      const mimeTypes: Record<string, string> = {
        mp4: 'video/mp4',
        mkv: 'video/x-matroska',
        avi: 'video/x-msvideo',
        mov: 'video/quicktime',
        webm: 'video/webm',
      };
      const contentType = mimeTypes[ext || 'mp4'] || 'video/mp4';

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileStats.size - 1;
        const chunkSize = end - start + 1;

        reply.raw.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileStats.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
        });

        return reply.send(createReadStream(filePath, { start, end }));
      } else {
        reply.header('Content-Type', contentType);
        reply.header('Content-Length', fileStats.size);
        reply.header('Accept-Ranges', 'bytes');
        return reply.send(createReadStream(filePath));
      }
    } catch (err) {
      console.error('Error streaming video:', err);
      return reply.status(500).send({ error: 'Failed to stream video' });
    }
  });

  // Copy entire folder to quickies
  fastify.post('/inbox/folders/:folderName/copy-to-quickies', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      // Collect all video files from folder
      const videoFiles: Array<{ filename: string; path: string; subfolder?: string }> = [];

      const collectFiles = (dirPath: string, subfolder?: string): void => {
        const entries = readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const entryPath = join(dirPath, entry.name);
          if (entry.isDirectory()) {
            collectFiles(entryPath, entry.name);
          } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
            videoFiles.push({ filename: entry.name, path: entryPath, subfolder });
          }
        }
      };

      collectFiles(folderPath);
      sendEvent({ type: 'start', totalFiles: videoFiles.length, destination: QUICKIES_PATH });

      const results: Array<{
        filename: string;
        success: boolean;
        skipped?: boolean;
        reason?: string;
        error?: string;
      }> = [];
      let completed = 0;

      for (const file of videoFiles) {
        sendEvent({ type: 'progress', currentFile: file.filename, completed, total: videoFiles.length });

        try {
          // Check duration (quickies max 60s)
          const metadata = await getVideoMetadata(file.path);
          if (metadata.duration > 60) {
            results.push({ filename: file.filename, success: false, skipped: true, reason: 'Duration exceeds 60 seconds' });
            completed++;
            continue;
          }

          const destPath = join(QUICKIES_PATH, file.filename);

          // Skip if already exists
          if (existsSync(destPath)) {
            results.push({ filename: file.filename, success: false, skipped: true, reason: 'File already exists' });
            completed++;
            continue;
          }

          // Copy file
          await copyFile(file.path, destPath);
          results.push({ filename: file.filename, success: true });
        } catch (err) {
          results.push({ filename: file.filename, success: false, error: err instanceof Error ? err.message : 'Unknown error' });
        }

        completed++;
      }

      sendEvent({ type: 'complete', results });
      reply.raw.end();
    } catch (err) {
      console.error('Error copying folder to quickies:', err);
      sendEvent({ type: 'error', error: err instanceof Error ? err.message : 'Unknown error' });
      reply.raw.end();
    }
  });

  // Copy selected files from folder to public directory
  fastify.post('/inbox/folders/:folderName/files/copy-to-public', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { filenames, category } = request.body as {
      filenames: Array<{ filename: string; subfolder?: string }>;
      category: 'videos' | 'curated' | 'compilations' | 'playback' | 'quickies';
    };

    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return reply.status(400).send({ error: 'Filenames are required' });
    }

    const destDir = CATEGORY_PATHS[category];
    if (!destDir) {
      return reply.status(400).send({ error: 'Invalid category' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'start', totalFiles: filenames.length, destination: destDir });

    const results: Array<{
      filename: string;
      success: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
    }> = [];
    let completed = 0;

    for (const file of filenames) {
      sendEvent({ type: 'progress', currentFile: file.filename, completed, total: filenames.length });

      let sourcePath = join(folderPath, file.filename);
      if (file.subfolder) {
        sourcePath = join(folderPath, file.subfolder, file.filename);
      }

      // Security check
      if (!sourcePath.startsWith(folderPath)) {
        results.push({ filename: file.filename, success: false, error: 'Invalid file path' });
        completed++;
        continue;
      }

      if (!existsSync(sourcePath)) {
        results.push({ filename: file.filename, success: false, error: 'File not found' });
        completed++;
        continue;
      }

      try {
        // Check duration for quickies
        if (category === 'quickies') {
          const metadata = await getVideoMetadata(sourcePath);
          if (metadata.duration > 60) {
            results.push({ filename: file.filename, success: false, skipped: true, reason: 'Duration exceeds 60 seconds' });
            completed++;
            continue;
          }
        }

        const destPath = join(destDir, file.filename);

        // Skip if already exists
        if (existsSync(destPath)) {
          results.push({ filename: file.filename, success: false, skipped: true, reason: 'File already exists' });
          completed++;
          continue;
        }

        // Copy file
        await copyFile(sourcePath, destPath);
        results.push({ filename: file.filename, success: true });
      } catch (err) {
        results.push({ filename: file.filename, success: false, error: err instanceof Error ? err.message : 'Unknown error' });
      }

      completed++;
    }

    sendEvent({ type: 'complete', results });
    reply.raw.end();
  });

  // Delete selected files from folder
  fastify.delete('/inbox/folders/:folderName/files', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { filenames } = request.body as {
      filenames: Array<{ filename: string; subfolder?: string }>;
    };

    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return reply.status(400).send({ error: 'Filenames are required' });
    }

    const results: Array<{
      filename: string;
      success: boolean;
      error?: string;
    }> = [];

    for (const file of filenames) {
      let sourcePath = join(folderPath, file.filename);
      if (file.subfolder) {
        sourcePath = join(folderPath, file.subfolder, file.filename);
      }

      // Security check
      if (!sourcePath.startsWith(folderPath)) {
        results.push({ filename: file.filename, success: false, error: 'Invalid file path' });
        continue;
      }

      if (!existsSync(sourcePath)) {
        results.push({ filename: file.filename, success: false, error: 'File not found' });
        continue;
      }

      try {
        await unlink(sourcePath);

        // Also delete thumbnail if it exists
        const thumbFilename = `inbox_${decodedFolderName}_${file.filename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        if (existsSync(thumbPath)) {
          await unlink(thumbPath);
        }

        results.push({ filename: file.filename, success: true });
      } catch (err) {
        results.push({ filename: file.filename, success: false, error: err instanceof Error ? err.message : 'Unknown error' });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;

    return { success: true, deleted: successful, failed, results };
  });

  // Delete folder and contents
  fastify.delete('/inbox/folders/:folderName', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    try {
      // Recursively delete folder contents
      await rm(folderPath, { recursive: true, force: true });

      // Delete folder record from database if it exists
      await db.delete(schema.digestOutputFolders)
        .where(eq(schema.digestOutputFolders.folderPath, folderPath));

      // Clean up any thumbnails for this folder
      const thumbPrefix = `inbox_folder_${decodedFolderName.replace(/[^a-zA-Z0-9]/g, '_')}_`;
      try {
        const thumbEntries = readdirSync(THUMBNAILS_DIR);
        for (const thumbFile of thumbEntries) {
          if (thumbFile.startsWith(thumbPrefix)) {
            await unlink(join(THUMBNAILS_DIR, thumbFile));
          }
        }
      } catch {
        // Ignore thumbnail cleanup errors
      }

      return { success: true };
    } catch (err) {
      console.error('Error deleting folder:', err);
      return reply.status(500).send({ error: 'Failed to delete folder' });
    }
  });

  // Rename folder in inbox
  fastify.post('/inbox/folders/:folderName/rename', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { newName } = request.body as { newName: string };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!newName || newName.includes('..') || newName.includes('/') || newName.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid new folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    const newFolderPath = join(INBOX_PATH, newName);

    // Check if new name already exists
    if (existsSync(newFolderPath)) {
      return reply.status(400).send({ error: 'A folder with that name already exists' });
    }

    try {
      // Rename the directory
      await rename(folderPath, newFolderPath);

      // Update database records if any
      await db.update(schema.digestOutputFolders)
        .set({ folderPath: newFolderPath })
        .where(eq(schema.digestOutputFolders.folderPath, folderPath));

      return { success: true, newName };
    } catch (err) {
      console.error('Error renaming folder:', err);
      return reply.status(500).send({ error: 'Failed to rename folder' });
    }
  });

  // Copy entire folder to public directory
  fastify.post('/inbox/folders/:folderName/copy-to-public', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { category } = request.body as { category: 'videos' | 'curated' | 'compilations' | 'playback' | 'quickies' };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    // Handle quickies specially (has its own endpoint with duration validation)
    if (category === 'quickies') {
      // Redirect to existing quickies endpoint logic
      const destDir = QUICKIES_PATH;

      // Set up SSE response
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });

      const sendEvent = (data: object) => {
        reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      try {
        // Collect all video files from folder
        const videoFiles: Array<{ filename: string; path: string }> = [];

        const collectFiles = (dirPath: string): void => {
          const entries = readdirSync(dirPath, { withFileTypes: true });
          for (const entry of entries) {
            const entryPath = join(dirPath, entry.name);
            if (entry.isDirectory()) {
              collectFiles(entryPath);
            } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
              videoFiles.push({ filename: entry.name, path: entryPath });
            }
          }
        };

        collectFiles(folderPath);
        sendEvent({ type: 'start', totalFiles: videoFiles.length, destination: destDir });

        const results: Array<{
          filename: string;
          success: boolean;
          skipped?: boolean;
          reason?: string;
          error?: string;
        }> = [];
        let completed = 0;

        for (const file of videoFiles) {
          sendEvent({ type: 'progress', currentFile: file.filename, completed, total: videoFiles.length });

          try {
            // Check duration (quickies max 60s)
            const metadata = await getVideoMetadata(file.path);
            if (metadata.duration > 60) {
              results.push({ filename: file.filename, success: false, skipped: true, reason: 'Duration exceeds 60 seconds' });
              completed++;
              continue;
            }

            const destPath = join(destDir, file.filename);

            // Skip if already exists
            if (existsSync(destPath)) {
              results.push({ filename: file.filename, success: false, skipped: true, reason: 'File already exists' });
              completed++;
              continue;
            }

            // Copy file
            await copyFile(file.path, destPath);
            results.push({ filename: file.filename, success: true });
          } catch (err) {
            results.push({ filename: file.filename, success: false, error: err instanceof Error ? err.message : 'Unknown error' });
          }

          completed++;
        }

        sendEvent({ type: 'complete', results });
        reply.raw.end();
      } catch (err) {
        console.error('Error copying folder to quickies:', err);
        sendEvent({ type: 'error', error: err instanceof Error ? err.message : 'Unknown error' });
        reply.raw.end();
      }
      return;
    }

    // For other categories (videos, curated, compilations, playback)
    if (!category || !CATEGORY_PATHS[category]) {
      return reply.status(400).send({ error: 'Invalid category' });
    }

    const destDir = CATEGORY_PATHS[category];

    // Create destination directory if it doesn't exist
    if (!existsSync(destDir)) {
      try {
        await mkdir(destDir, { recursive: true });
      } catch (err) {
        return reply.status(400).send({ error: `Failed to create destination directory: ${destDir}` });
      }
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      // Collect all video files from folder
      const videoFiles: Array<{ filename: string; path: string }> = [];

      const collectFiles = (dirPath: string): void => {
        const entries = readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const entryPath = join(dirPath, entry.name);
          if (entry.isDirectory()) {
            collectFiles(entryPath);
          } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
            videoFiles.push({ filename: entry.name, path: entryPath });
          }
        }
      };

      collectFiles(folderPath);
      sendEvent({ type: 'start', totalFiles: videoFiles.length, destination: destDir });

      const results: Array<{
        filename: string;
        success: boolean;
        newPath?: string;
        error?: string;
      }> = [];
      let completed = 0;

      for (const file of videoFiles) {
        sendEvent({ type: 'progress', currentFile: file.filename, completed, total: videoFiles.length });

        try {
          const destPath = join(destDir, file.filename);

          // Skip if already exists
          if (existsSync(destPath)) {
            results.push({ filename: file.filename, success: false, error: 'File already exists at destination' });
            completed++;
            continue;
          }

          // Copy file
          await copyFile(file.path, destPath);

          // Get metadata and add to publicMedia table
          try {
            const metadata = await getVideoMetadata(file.path);
            const fileStats = await stat(file.path);
            const orientation = metadata.width > metadata.height ? 'H' : 'V';

            // Generate thumbnail
            const thumbFilename = `public_${Date.now()}_${file.filename.replace(/\.[^.]+$/, '')}.jpg`;
            const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
            await generateThumbnail(destPath, thumbPath, metadata.duration);

            // Add to publicMedia table
            const [insertedMedia] = await db.insert(schema.publicMedia).values({
              path: destPath,
              filename: file.filename,
              directory: category,
              durationSeconds: Math.round(metadata.duration),
              quality: getQualityFromResolution(metadata.width, metadata.height),
              orientation,
              fileSize: fileStats.size,
              thumbnailPath: `/admin/public-media/thumbnail/${encodeURIComponent(thumbFilename)}`,
              createdAt: new Date(),
            }).returning();

            // Auto-tag with performers from digest (if any)
            try {
              await autoTagPublicMediaWithPerformers(insertedMedia.id, file.path);
            } catch (perfTagErr) {
              console.warn('Auto-tagging performers failed:', perfTagErr);
            }
          } catch (metaErr) {
            console.error('Failed to add to publicMedia:', metaErr);
            // File was still copied, just metadata failed
          }

          results.push({ filename: file.filename, success: true, newPath: destPath });
          sendEvent({ type: 'file_complete', filename: file.filename, newPath: destPath });
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Unknown error';
          results.push({ filename: file.filename, success: false, error: errorMsg });
          sendEvent({ type: 'file_error', filename: file.filename, error: errorMsg });
        }

        completed++;
      }

      const successful = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      sendEvent({ type: 'complete', successful, failed, results });
      reply.raw.end();
    } catch (err) {
      console.error('Error copying folder to public:', err);
      sendEvent({ type: 'error', error: err instanceof Error ? err.message : 'Unknown error' });
      reply.raw.end();
    }
  });

  // Copy entire folder to local library
  fastify.post('/inbox/folders/:folderName/copy-to-local', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { destinationType, subdirectory } = request.body as {
      destinationType: 'studios' | 'onlyfans' | 'gifs' | 'private';
      subdirectory?: string;
    };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    if (!destinationType || !LOCAL_LIBRARY_PATHS[destinationType]) {
      return reply.status(400).send({ error: 'Invalid destination type' });
    }

    // Build destination path with path traversal protection
    let destDir = LOCAL_LIBRARY_PATHS[destinationType];
    if (subdirectory) {
      const sanitized = sanitizeSubdirectory(destDir, subdirectory);
      if (!sanitized) {
        return reply.status(400).send({ error: 'Invalid subdirectory path' });
      }
      destDir = sanitized;
    }

    // Create destination directory if it doesn't exist
    if (!existsSync(destDir)) {
      try {
        await mkdir(destDir, { recursive: true });
      } catch (err) {
        return reply.status(400).send({ error: `Failed to create destination directory: ${destDir}` });
      }
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      // Collect all video files from folder
      const videoFiles: Array<{ filename: string; path: string }> = [];

      const collectFiles = (dirPath: string): void => {
        const entries = readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const entryPath = join(dirPath, entry.name);
          if (entry.isDirectory()) {
            collectFiles(entryPath);
          } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
            videoFiles.push({ filename: entry.name, path: entryPath });
          }
        }
      };

      collectFiles(folderPath);
      sendEvent({ type: 'start', totalFiles: videoFiles.length, destination: destDir });

      const results: Array<{
        filename: string;
        success: boolean;
        newPath?: string;
        error?: string;
      }> = [];
      let completed = 0;

      for (const file of videoFiles) {
        sendEvent({ type: 'progress', currentFile: file.filename, completed, total: videoFiles.length });

        try {
          const destPath = join(destDir, file.filename);

          // Skip if already exists
          if (existsSync(destPath)) {
            results.push({ filename: file.filename, success: false, error: 'File already exists at destination' });
            completed++;
            continue;
          }

          // Copy file
          await copyFile(file.path, destPath);

          results.push({ filename: file.filename, success: true, newPath: destPath });
          sendEvent({ type: 'file_complete', filename: file.filename, newPath: destPath });
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Unknown error';
          results.push({ filename: file.filename, success: false, error: errorMsg });
          sendEvent({ type: 'file_error', filename: file.filename, error: errorMsg });
        }

        completed++;
      }

      const successful = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      sendEvent({ type: 'complete', successful, failed, results });
      reply.raw.end();
    } catch (err) {
      console.error('Error copying folder to local:', err);
      sendEvent({ type: 'error', error: err instanceof Error ? err.message : 'Unknown error' });
      reply.raw.end();
    }
  });

  // Generate GIFs for all videos in a folder
  fastify.post('/inbox/folders/:folderName/generate-gifs', async (request, reply) => {
    const { folderName } = request.params as { folderName: string };
    const { segmentDuration = 59 } = request.body as { segmentDuration?: number };
    const decodedFolderName = decodeURIComponent(folderName);
    const folderPath = join(INBOX_PATH, decodedFolderName);

    // Security check
    if (!folderPath.startsWith(INBOX_PATH) || decodedFolderName.includes('..')) {
      return reply.status(400).send({ error: 'Invalid folder name' });
    }

    if (!existsSync(folderPath)) {
      return reply.status(404).send({ error: 'Folder not found' });
    }

    try {
      // Collect all video files from folder
      const videoFiles: Array<{ filename: string; path: string }> = [];

      const collectFiles = (dirPath: string): void => {
        const entries = readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          const entryPath = join(dirPath, entry.name);
          if (entry.isDirectory()) {
            collectFiles(entryPath);
          } else if (entry.isFile() && /\.(mp4|mkv|avi|mov|webm)$/i.test(entry.name)) {
            videoFiles.push({ filename: entry.name, path: entryPath });
          }
        }
      };

      collectFiles(folderPath);

      if (videoFiles.length === 0) {
        return reply.status(400).send({ error: 'No video files found in folder' });
      }

      // Create a job for each video
      const jobIds: number[] = [];

      for (const file of videoFiles) {
        const [job] = await db.insert(schema.jobs).values({
          type: 'generate_gif',
          status: 'pending',
          params: {
            videoPath: file.path,
            segmentDuration,
          },
          createdAt: new Date(),
        }).returning();

        jobIds.push(job.id);

        // Start the job asynchronously
        setImmediate(() => executeJob(job.id));
      }

      return { success: true, jobIds, totalFiles: videoFiles.length };
    } catch (err) {
      console.error('Error creating GIF generation jobs for folder:', err);
      return reply.status(500).send({ error: 'Failed to create jobs' });
    }
  });

  // Move files from inbox to destination
  fastify.post('/inbox/move', async (request, reply) => {
    const { filenames, destinationType, subdirectory } = request.body as {
      filenames: string[];
      destinationType: 'studios' | 'onlyfans' | 'gifs' | 'private';
      subdirectory?: string;
    };

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return reply.status(400).send({ error: 'Filenames are required' });
    }

    if (!destinationType || !LOCAL_LIBRARY_PATHS[destinationType]) {
      return reply.status(400).send({ error: 'Invalid destination type' });
    }

    // Build destination path with path traversal protection
    let destDir = LOCAL_LIBRARY_PATHS[destinationType];
    if (subdirectory) {
      const sanitized = sanitizeSubdirectory(destDir, subdirectory);
      if (!sanitized) {
        return reply.status(400).send({ error: 'Invalid subdirectory path' });
      }
      destDir = sanitized;
    }

    // Create destination directory if it doesn't exist
    if (!existsSync(destDir)) {
      try {
        await mkdir(destDir, { recursive: true });
      } catch (err) {
        return reply.status(400).send({ error: `Failed to create destination directory: ${destDir}` });
      }
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'start', totalFiles: filenames.length, destination: destDir });

    const results: Array<{
      filename: string;
      success: boolean;
      newPath?: string;
      error?: string;
    }> = [];
    let completed = 0;

    for (const filename of filenames) {
      const decodedFilename = decodeURIComponent(filename);
      const sourcePath = join(INBOX_PATH, decodedFilename);

      sendEvent({ type: 'progress', currentFile: decodedFilename, completed, total: filenames.length });

      // Security check
      if (!sourcePath.startsWith(INBOX_PATH)) {
        results.push({ filename: decodedFilename, success: false, error: 'Invalid filename' });
        completed++;
        continue;
      }

      if (!existsSync(sourcePath)) {
        results.push({ filename: decodedFilename, success: false, error: 'File not found' });
        completed++;
        continue;
      }

      try {
        const destPath = join(destDir, decodedFilename);

        // Check if file already exists at destination
        if (existsSync(destPath)) {
          results.push({ filename: decodedFilename, success: false, error: 'File already exists at destination' });
          completed++;
          continue;
        }

        // Move file (copy then delete for cross-filesystem moves)
        await copyFile(sourcePath, destPath);
        await unlink(sourcePath);

        // Delete thumbnail if it exists
        const thumbFilename = `inbox_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        if (existsSync(thumbPath)) {
          await unlink(thumbPath);
        }

        results.push({ filename: decodedFilename, success: true, newPath: destPath });
        completed++;
        sendEvent({ type: 'file_complete', filename: decodedFilename, newPath: destPath });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ filename: decodedFilename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', filename: decodedFilename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // Generate GIFs from inbox file (trigger job)
  fastify.post('/inbox/generate-gifs', async (request, reply) => {
    const { filename, segmentDuration = 59 } = request.body as {
      filename: string;
      segmentDuration?: number;
    };

    if (!filename) {
      return reply.status(400).send({ error: 'Filename is required' });
    }

    const decodedFilename = decodeURIComponent(filename);
    const filePath = join(INBOX_PATH, decodedFilename);

    // Security check
    if (!filePath.startsWith(INBOX_PATH)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'File not found' });
    }

    try {
      // Create a job for GIF generation
      const [job] = await db.insert(schema.jobs).values({
        type: 'generate_gif',
        status: 'pending',
        params: {
          videoPath: filePath,
          segmentDuration,
        },
        createdAt: new Date(),
      }).returning();

      // Start the job asynchronously
      setImmediate(() => executeJob(job.id));

      return { success: true, jobId: job.id };
    } catch (err) {
      console.error('Error creating GIF generation job:', err);
      return reply.status(500).send({ error: 'Failed to create job' });
    }
  });

  // Copy inbox files to public directory (keeps original in inbox)
  fastify.post('/inbox/copy-to-public', async (request, reply) => {
    const { filenames, category, tagIds } = request.body as {
      filenames: string[];
      category: 'videos' | 'compilations' | 'curated' | 'playback';
      tagIds?: number[];
    };

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return reply.status(400).send({ error: 'Filenames are required' });
    }

    if (!category || !CATEGORY_PATHS[category]) {
      return reply.status(400).send({ error: 'Invalid category' });
    }

    const destDir = CATEGORY_PATHS[category];

    // Create destination directory if it doesn't exist
    if (!existsSync(destDir)) {
      try {
        await mkdir(destDir, { recursive: true });
      } catch (err) {
        return reply.status(400).send({ error: `Failed to create destination directory: ${destDir}` });
      }
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'start', totalFiles: filenames.length, destination: destDir });

    const results: Array<{
      filename: string;
      success: boolean;
      newPath?: string;
      error?: string;
    }> = [];
    let completed = 0;

    for (const filename of filenames) {
      const decodedFilename = decodeURIComponent(filename);
      const sourcePath = join(INBOX_PATH, decodedFilename);

      sendEvent({ type: 'progress', currentFile: decodedFilename, completed, total: filenames.length });

      // Security check
      if (!sourcePath.startsWith(INBOX_PATH)) {
        results.push({ filename: decodedFilename, success: false, error: 'Invalid filename' });
        completed++;
        continue;
      }

      if (!existsSync(sourcePath)) {
        results.push({ filename: decodedFilename, success: false, error: 'File not found' });
        completed++;
        continue;
      }

      try {
        const destPath = join(destDir, decodedFilename);

        // Check if file already exists at destination
        if (existsSync(destPath)) {
          results.push({ filename: decodedFilename, success: false, error: 'File already exists at destination' });
          completed++;
          continue;
        }

        // Copy file (keep original in inbox)
        await copyFile(sourcePath, destPath);

        // Get metadata and add to publicMedia table
        try {
          const metadata = await getVideoMetadata(sourcePath);
          const fileStats = await stat(sourcePath);
          const orientation = metadata.width > metadata.height ? 'H' : 'V';

          // Generate thumbnail
          const thumbFilename = `public_${Date.now()}_${decodedFilename.replace(/\.[^.]+$/, '')}.jpg`;
          const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
          await generateThumbnail(destPath, thumbPath, metadata.duration);

          // Add to publicMedia table
          const [insertedMedia] = await db.insert(schema.publicMedia).values({
            path: destPath,
            filename: decodedFilename,
            directory: category,
            durationSeconds: Math.round(metadata.duration),
            quality: getQualityFromResolution(metadata.width, metadata.height),
            orientation,
            fileSize: fileStats.size,
            thumbnailPath: `/admin/public-media/thumbnail/${encodeURIComponent(thumbFilename)}`,
            createdAt: new Date(),
          }).returning();

          // Auto-tag with performers from digest (if any)
          try {
            await autoTagPublicMediaWithPerformers(insertedMedia.id, sourcePath);
          } catch (perfTagErr) {
            console.warn('Auto-tagging performers failed:', perfTagErr);
          }

          // Apply tags if provided
          if (tagIds && tagIds.length > 0 && insertedMedia) {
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
        } catch (metaErr) {
          console.error('Failed to add to publicMedia:', metaErr);
          // File was still copied, just metadata failed
        }

        results.push({ filename: decodedFilename, success: true, newPath: destPath });
        completed++;
        sendEvent({ type: 'file_complete', filename: decodedFilename, newPath: destPath });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ filename: decodedFilename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', filename: decodedFilename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // Copy inbox files to local directory (keeps original in inbox)
  fastify.post('/inbox/copy-to-local', async (request, reply) => {
    const { filenames, destinationType, subdirectory } = request.body as {
      filenames: string[];
      destinationType: 'studios' | 'onlyfans' | 'gifs' | 'private';
      subdirectory?: string;
    };

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return reply.status(400).send({ error: 'Filenames are required' });
    }

    if (!destinationType || !LOCAL_LIBRARY_PATHS[destinationType]) {
      return reply.status(400).send({ error: 'Invalid destination type' });
    }

    // Build destination path with path traversal protection
    let destDir = LOCAL_LIBRARY_PATHS[destinationType];
    if (subdirectory) {
      const sanitized = sanitizeSubdirectory(destDir, subdirectory);
      if (!sanitized) {
        return reply.status(400).send({ error: 'Invalid subdirectory path' });
      }
      destDir = sanitized;
    }

    // Create destination directory if it doesn't exist
    if (!existsSync(destDir)) {
      try {
        await mkdir(destDir, { recursive: true });
      } catch (err) {
        return reply.status(400).send({ error: `Failed to create destination directory: ${destDir}` });
      }
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'start', totalFiles: filenames.length, destination: destDir });

    const results: Array<{
      filename: string;
      success: boolean;
      newPath?: string;
      error?: string;
    }> = [];
    let completed = 0;

    for (const filename of filenames) {
      const decodedFilename = decodeURIComponent(filename);
      const sourcePath = join(INBOX_PATH, decodedFilename);

      sendEvent({ type: 'progress', currentFile: decodedFilename, completed, total: filenames.length });

      // Security check
      if (!sourcePath.startsWith(INBOX_PATH)) {
        results.push({ filename: decodedFilename, success: false, error: 'Invalid filename' });
        completed++;
        continue;
      }

      if (!existsSync(sourcePath)) {
        results.push({ filename: decodedFilename, success: false, error: 'File not found' });
        completed++;
        continue;
      }

      try {
        const destPath = join(destDir, decodedFilename);

        // Check if file already exists at destination
        if (existsSync(destPath)) {
          results.push({ filename: decodedFilename, success: false, error: 'File already exists at destination' });
          completed++;
          continue;
        }

        // Copy file (keep original in inbox)
        await copyFile(sourcePath, destPath);

        results.push({ filename: decodedFilename, success: true, newPath: destPath });
        completed++;
        sendEvent({ type: 'file_complete', filename: decodedFilename, newPath: destPath });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ filename: decodedFilename, success: false, error: errorMsg });
        completed++;
        sendEvent({ type: 'file_error', filename: decodedFilename, error: errorMsg });
      }
    }

    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    sendEvent({ type: 'complete', successful, failed, results });
    reply.raw.end();
  });

  // ==========================================
  // GIF Creator Endpoints (for Quickies)
  // ==========================================

  const GIFS_PATH = process.env.GIFS_PATH || '/media/gifs';

  // List GIF creator directories
  fastify.get('/gifs/creators', async () => {
    if (!existsSync(GIFS_PATH)) {
      return { creators: [] };
    }

    const entries = readdirSync(GIFS_PATH, { withFileTypes: true });
    const creators = entries
      .filter((e: { isDirectory: () => boolean; name: string }) => e.isDirectory() && !e.name.startsWith('.'))
      .map((d: { name: string }) => {
        const creatorPath = join(GIFS_PATH, d.name);
        // Count video files in the creator directory
        const files = readdirSync(creatorPath).filter((f: string) =>
          /\.(mp4|webm|mov|mkv)$/i.test(f)
        );
        return {
          name: d.name,
          path: creatorPath,
          videoCount: files.length,
        };
      })
      .filter((c: { videoCount: number }) => c.videoCount > 0)
      .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));

    return { creators };
  });

  // Bulk copy GIF creator folder to quickies
  fastify.post('/gifs/copy-to-quickies', async (request: FastifyRequest, reply: FastifyReply) => {
    const { creatorName } = request.body as { creatorName: string };

    if (!creatorName) {
      return reply.status(400).send({ error: 'Creator name is required' });
    }

    // Sanitize creator name to prevent path traversal
    const sanitizedName = creatorName.replace(/\.\./g, '').replace(/^\//, '');
    const sourcePath = join(GIFS_PATH, sanitizedName);

    // Security check
    if (!sourcePath.startsWith(GIFS_PATH) || !existsSync(sourcePath)) {
      return reply.status(400).send({ error: 'Invalid creator' });
    }

    // Check if it's a directory
    const stats = statSync(sourcePath);
    if (!stats.isDirectory()) {
      return reply.status(400).send({ error: 'Not a directory' });
    }

    // Get all video files in the creator directory
    const files = readdirSync(sourcePath).filter((f: string) =>
      /\.(mp4|webm|mov|mkv)$/i.test(f)
    );

    if (files.length === 0) {
      return reply.status(400).send({ error: 'No video files found in creator directory' });
    }

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    const sendEvent = (data: Record<string, unknown>) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'start', total: files.length, creator: sanitizedName });

    const results: Array<{ filename: string; success: boolean; error?: string; skipped?: boolean; reason?: string }> = [];
    let completed = 0;

    for (const filename of files) {
      const fileSourcePath = join(sourcePath, filename);
      const destPath = join(QUICKIES_PATH, filename);

      sendEvent({ type: 'progress', current: completed + 1, total: files.length, filename });

      try {
        // Check if file already exists at destination
        if (existsSync(destPath)) {
          results.push({ filename, success: false, skipped: true, reason: 'Already exists in quickies' });
          completed++;
          continue;
        }

        // Get video metadata to check duration
        const metadata = await getVideoMetadata(fileSourcePath);
        const duration = metadata?.duration || 0;

        // Skip files longer than 60 seconds with a warning
        if (duration > 60) {
          results.push({ filename, success: false, skipped: true, reason: `Duration ${Math.round(duration)}s exceeds 60s limit` });
          sendEvent({ type: 'file_skipped', filename, reason: `Duration ${Math.round(duration)}s exceeds 60s limit` });
          completed++;
          continue;
        }

        // Copy file to quickies
        await copyFile(fileSourcePath, destPath);

        // Generate thumbnail
        let thumbnailPath: string | null = null;
        const thumbFilename = `${filename.replace(/\.[^.]+$/, '')}_thumb.jpg`;
        const thumbPath = join(THUMBNAILS_DIR, thumbFilename);
        try {
          await generateThumbnail(destPath, thumbPath);
          thumbnailPath = `/thumbnails/${thumbFilename}`;
        } catch (thumbErr) {
          console.error(`Failed to generate thumbnail for ${filename}:`, thumbErr);
        }

        // Determine quality and orientation
        const quality = metadata?.width && metadata?.height
          ? (Math.max(metadata.width, metadata.height) >= 2160 ? '4K'
            : Math.max(metadata.width, metadata.height) >= 1440 ? '1440p'
            : Math.max(metadata.width, metadata.height) >= 1080 ? '1080p'
            : Math.max(metadata.width, metadata.height) >= 720 ? '720p'
            : Math.max(metadata.width, metadata.height) >= 480 ? '480p'
            : 'SD')
          : null;
        const orientation = metadata?.width && metadata?.height
          ? (metadata.height > metadata.width ? 'V' : 'H')
          : null;

        // Create public media entry
        const [insertedQuickie] = await db.insert(schema.publicMedia).values({
          path: destPath,
          filename,
          category: 'quickies',
          durationSeconds: Math.round(duration),
          quality,
          orientation,
          thumbnailPath,
          createdAt: new Date(),
          uploaderId: null, // Admin upload, no user
        }).returning();

        // Auto-tag with performers from digest (if any)
        try {
          await autoTagPublicMediaWithPerformers(insertedQuickie.id, fileSourcePath);
        } catch (perfTagErr) {
          console.warn('Auto-tagging performers failed:', perfTagErr);
        }

        results.push({ filename, success: true });
        sendEvent({ type: 'file_complete', filename });
        completed++;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        results.push({ filename, success: false, error: errorMsg });
        sendEvent({ type: 'file_error', filename, error: errorMsg });
        completed++;
      }
    }

    const successful = results.filter(r => r.success).length;
    const skipped = results.filter(r => r.skipped).length;
    const failed = results.filter(r => !r.success && !r.skipped).length;
    sendEvent({ type: 'complete', successful, skipped, failed, results });
    reply.raw.end();
  });

  // ==========================================
  // Organize & Publish Feature
  // ==========================================

  // Preview what will be organized and published
  fastify.get('/inbox/organize-publish-preview', async (request, reply) => {
    try {
      const { includePreviouslyPublished, excludeShortVideos } = request.query as {
        includePreviouslyPublished?: string;
        excludeShortVideos?: string;
      };
      const includePublished = includePreviouslyPublished === 'true';
      const filterShortVideos = excludeShortVideos === 'true';
      const SHORT_VIDEO_THRESHOLD = 15; // seconds

      // Get all previously published source paths (for filtering)
      const publishedPaths = new Set<string>();
      if (!includePublished) {
        const published = await db
          .select({ sourceInboxPath: schema.publishedInboxFiles.sourceInboxPath })
          .from(schema.publishedInboxFiles);
        for (const p of published) {
          publishedPaths.add(p.sourceInboxPath);
        }
      }

      // Query unpublished digest clips
      const unpublishedClips = await db
        .select({
          id: schema.digestGeneratedClips.id,
          clipPath: schema.digestGeneratedClips.clipPath,
          digestId: schema.digestGeneratedClips.digestId,
          selectedClipId: schema.digestGeneratedClips.selectedClipId,
          clipType: schema.digestSelectedClips.clipType,
          startTime: schema.digestSelectedClips.startTime,
          endTime: schema.digestSelectedClips.endTime,
        })
        .from(schema.digestGeneratedClips)
        .innerJoin(
          schema.digestSelectedClips,
          eq(schema.digestGeneratedClips.selectedClipId, schema.digestSelectedClips.id)
        )
        .where(
          and(
            isNull(schema.digestGeneratedClips.publishedAt),
            isNotNull(schema.digestGeneratedClips.clipPath),
            eq(schema.digestGeneratedClips.status, 'completed')
          )
        );

      // Categorize clips based on rules
      const clipsByCategory = {
        curated: [] as typeof unpublishedClips,
        quickies: [] as typeof unpublishedClips,
        videos: [] as typeof unpublishedClips,
      };
      const tooShortDbClips: typeof unpublishedClips = [];

      for (const clip of unpublishedClips) {
        const duration = (clip.endTime || 0) - (clip.startTime || 0);

        // Filter out short videos if enabled
        if (filterShortVideos && duration < SHORT_VIDEO_THRESHOLD) {
          tooShortDbClips.push(clip);
          continue;
        }

        if (clip.clipType === 'highlight') {
          clipsByCategory.curated.push(clip);
        } else if (duration <= 60) {
          clipsByCategory.quickies.push(clip);
        } else {
          clipsByCategory.videos.push(clip);
        }
      }

      // Query inbox videos (exclude digest output folders)
      let inboxVideos: Array<{ filename: string; path: string; size: number }> = [];
      if (existsSync(INBOX_PATH)) {
        const scanInboxDir = (dir: string, relativePath = ''): typeof inboxVideos => {
          const results: typeof inboxVideos = [];
          try {
            const entries = readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
              const fullPath = join(dir, entry.name);
              const relPath = relativePath ? join(relativePath, entry.name) : entry.name;

              if (entry.isDirectory()) {
                // Skip digest output folders (clips, scenes, and any subfolder pattern)
                if (entry.name === 'clips' ||
                    fullPath.includes('/clips/') ||
                    entry.name.startsWith('Scenes - ') ||
                    entry.name.startsWith('Clips - ')) {
                  continue;
                }
                results.push(...scanInboxDir(fullPath, relPath));
              } else if (entry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(entry.name)) {
                const stats = statSync(fullPath);
                results.push({
                  filename: entry.name,
                  path: fullPath,
                  size: stats.size,
                });
              }
            }
          } catch (err) {
            console.error('Error scanning inbox:', err);
          }
          return results;
        };

        inboxVideos = scanInboxDir(INBOX_PATH);
      }

      // Scan for scene folders and their files
      interface SceneFile {
        filename: string;
        path: string;
        size: number;
        duration: number;
        folderPath: string;
        folderName: string;
      }
      const sceneFiles: SceneFile[] = [];

      if (existsSync(INBOX_PATH)) {
        try {
          // First, collect all scene file paths (fast, synchronous)
          const scenePendingFiles: Array<{
            filename: string;
            path: string;
            size: number;
            folderPath: string;
            folderName: string;
          }> = [];

          const entries = readdirSync(INBOX_PATH, { withFileTypes: true });
          for (const entry of entries) {
            // Match "Scenes - " folder pattern
            if (entry.isDirectory() && entry.name.startsWith('Scenes - ')) {
              const folderPath = join(INBOX_PATH, entry.name);
              const sceneEntries = readdirSync(folderPath, { withFileTypes: true });

              for (const sceneEntry of sceneEntries) {
                if (sceneEntry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(sceneEntry.name)) {
                  const filePath = join(folderPath, sceneEntry.name);
                  try {
                    const stats = statSync(filePath);
                    scenePendingFiles.push({
                      filename: sceneEntry.name,
                      path: filePath,
                      size: stats.size,
                      folderPath,
                      folderName: entry.name,
                    });
                  } catch (err) {
                    console.error(`Error getting scene file stats: ${filePath}`, err);
                  }
                }
              }
            }
          }

          // Process durations in parallel batches (10 concurrent)
          const BATCH_SIZE = 10;
          for (let i = 0; i < scenePendingFiles.length; i += BATCH_SIZE) {
            const batch = scenePendingFiles.slice(i, i + BATCH_SIZE);
            const results = await Promise.allSettled(
              batch.map(async (file) => {
                const duration = await getVideoDurationOnly(file.path);
                return { ...file, duration };
              })
            );
            for (const result of results) {
              if (result.status === 'fulfilled') {
                sceneFiles.push(result.value);
              } else {
                console.error('Error getting scene duration:', result.reason);
              }
            }
          }
        } catch (err) {
          console.error('Error scanning scene folders:', err);
        }
      }

      // Filter out previously published scenes and categorize by duration
      const unpublishedScenes = sceneFiles.filter(s => !publishedPaths.has(s.path));
      const skippedScenes = sceneFiles.filter(s => publishedPaths.has(s.path));

      // Filter out short videos if enabled
      const tooShortScenes = filterShortVideos
        ? unpublishedScenes.filter(s => s.duration < SHORT_VIDEO_THRESHOLD)
        : [];
      const eligibleScenes = filterShortVideos
        ? unpublishedScenes.filter(s => s.duration >= SHORT_VIDEO_THRESHOLD)
        : unpublishedScenes;

      const scenesByCategory = {
        quickies: eligibleScenes.filter(s => s.duration < 60),
        videos: eligibleScenes.filter(s => s.duration >= 60),
      };

      // Scan for clip folders and their files (filesystem-based, not database)
      interface ClipFile {
        filename: string;
        path: string;
        size: number;
        duration: number;
        folderPath: string;
        folderName: string;
      }
      const clipFiles: ClipFile[] = [];

      if (existsSync(INBOX_PATH)) {
        try {
          // First, collect all clip file paths (fast, synchronous)
          const clipPendingFiles: Array<{
            filename: string;
            path: string;
            size: number;
            folderPath: string;
            folderName: string;
          }> = [];

          const entries = readdirSync(INBOX_PATH, { withFileTypes: true });
          for (const entry of entries) {
            // Match "Clips - " folder pattern
            if (entry.isDirectory() && entry.name.startsWith('Clips - ')) {
              const folderPath = join(INBOX_PATH, entry.name);
              const clipEntries = readdirSync(folderPath, { withFileTypes: true });

              for (const clipEntry of clipEntries) {
                if (clipEntry.isFile() && /\.(mp4|webm|mov|mkv)$/i.test(clipEntry.name)) {
                  const filePath = join(folderPath, clipEntry.name);
                  try {
                    const stats = statSync(filePath);
                    clipPendingFiles.push({
                      filename: clipEntry.name,
                      path: filePath,
                      size: stats.size,
                      folderPath,
                      folderName: entry.name,
                    });
                  } catch (err) {
                    console.error(`Error getting clip file stats: ${filePath}`, err);
                  }
                }
              }
            }
          }

          // Process durations in parallel batches (10 concurrent)
          const CLIP_BATCH_SIZE = 10;
          for (let i = 0; i < clipPendingFiles.length; i += CLIP_BATCH_SIZE) {
            const batch = clipPendingFiles.slice(i, i + CLIP_BATCH_SIZE);
            const results = await Promise.allSettled(
              batch.map(async (file) => {
                const duration = await getVideoDurationOnly(file.path);
                return { ...file, duration };
              })
            );
            for (const result of results) {
              if (result.status === 'fulfilled') {
                clipFiles.push(result.value);
              } else {
                console.error('Error getting clip duration:', result.reason);
              }
            }
          }
        } catch (err) {
          console.error('Error scanning clip folders:', err);
        }
      }

      // Filter out previously published clips and categorize by duration (highlights based on filename)
      const unpublishedClipFiles = clipFiles.filter(c => !publishedPaths.has(c.path));
      const skippedClips = clipFiles.filter(c => publishedPaths.has(c.path));

      // Filter out short videos if enabled
      const tooShortClipFiles = filterShortVideos
        ? unpublishedClipFiles.filter(c => c.duration < SHORT_VIDEO_THRESHOLD)
        : [];
      const eligibleClipFiles = filterShortVideos
        ? unpublishedClipFiles.filter(c => c.duration >= SHORT_VIDEO_THRESHOLD)
        : unpublishedClipFiles;

      const clipFilesByCategory = {
        curated: eligibleClipFiles.filter(c => c.filename.toLowerCase().includes('highlight')),
        quickies: eligibleClipFiles.filter(c => !c.filename.toLowerCase().includes('highlight') && c.duration < 60),
        videos: eligibleClipFiles.filter(c => !c.filename.toLowerCase().includes('highlight') && c.duration >= 60),
      };

      // Filter out previously published inbox videos
      const unpublishedInboxVideos = inboxVideos.filter(v => !publishedPaths.has(v.path));
      const skippedInboxVideos = inboxVideos.filter(v => publishedPaths.has(v.path));

      return {
        clips: {
          curated: clipFilesByCategory.curated.map(c => ({
            id: 0,
            clipPath: c.path,
            duration: c.duration,
            clipType: 'highlight',
            filename: c.filename,
            folderName: c.folderName,
          })),
          quickies: clipFilesByCategory.quickies.map(c => ({
            id: 0,
            clipPath: c.path,
            duration: c.duration,
            clipType: 'clip',
            filename: c.filename,
            folderName: c.folderName,
          })),
          videos: clipFilesByCategory.videos.map(c => ({
            id: 0,
            clipPath: c.path,
            duration: c.duration,
            clipType: 'clip',
            filename: c.filename,
            folderName: c.folderName,
          })),
        },
        scenes: {
          quickies: scenesByCategory.quickies.map(s => ({
            filename: s.filename,
            path: s.path,
            duration: s.duration,
            folderName: s.folderName,
          })),
          videos: scenesByCategory.videos.map(s => ({
            filename: s.filename,
            path: s.path,
            duration: s.duration,
            folderName: s.folderName,
          })),
        },
        // Separate inbox videos: Highlights go to curated, others go to videos (locked)
        inboxHighlights: unpublishedInboxVideos
          .filter(v => v.filename.toLowerCase().includes('highlight'))
          .map(v => ({
            filename: v.filename,
            path: v.path,
            size: v.size,
          })),
        inboxVideos: unpublishedInboxVideos
          .filter(v => !v.filename.toLowerCase().includes('highlight'))
          .map(v => ({
            filename: v.filename,
            path: v.path,
            size: v.size,
          })),
        totals: {
          clipsToPublish: unpublishedClips.length,
          scenesToPublish: unpublishedScenes.length,
          inboxHighlightsCount: unpublishedInboxVideos.filter(v => v.filename.toLowerCase().includes('highlight')).length,
          videosToPublish: unpublishedInboxVideos.filter(v => !v.filename.toLowerCase().includes('highlight')).length,
          curatedCount: clipFilesByCategory.curated.length + unpublishedInboxVideos.filter(v => v.filename.toLowerCase().includes('highlight')).length,
          quickiesCount: clipFilesByCategory.quickies.length + scenesByCategory.quickies.length,
          videosCount: clipFilesByCategory.videos.length + scenesByCategory.videos.length + unpublishedInboxVideos.filter(v => !v.filename.toLowerCase().includes('highlight')).length,
        },
        // Include skipped counts for UI display
        skipped: {
          clips: skippedClips.length,
          scenes: skippedScenes.length,
          videos: skippedInboxVideos.length,
          total: skippedClips.length + skippedScenes.length + skippedInboxVideos.length,
        },
        // Include too short counts for UI display
        tooShort: {
          clips: tooShortDbClips.length + tooShortClipFiles.length,
          scenes: tooShortScenes.length,
          videos: 0, // Inbox videos don't have duration info in preview
          total: tooShortDbClips.length + tooShortClipFiles.length + tooShortScenes.length,
        },
      };
    } catch (err) {
      console.error('Error generating publish preview:', err);
      return reply.status(500).send({ error: 'Failed to generate preview' });
    }
  });

  // Execute organize and publish
  fastify.post('/inbox/organize-publish', async (request, reply) => {
    const { options, tagIds } = request.body as {
      options?: {
        runOrganize?: boolean;
        publishClips?: boolean;
        publishScenes?: boolean;
        publishVideos?: boolean;
        runScansAfter?: boolean;
        destructive?: boolean;
        includePreviouslyPublished?: boolean;
        excludeShortVideos?: boolean;
        deleteShortVideos?: boolean;
      };
      tagIds?: number[];
    };

    // Set up SSE response
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendEvent = (data: object) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await performOrganizePublish(
        options || {},
        tagIds || [],
        (event) => sendEvent(event),
      );
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      sendEvent({ type: 'error', message: errorMsg });
    }

    reply.raw.end();
  });

  // ==========================================
  // JoyTag Seeding Endpoints
  // ==========================================

  /**
   * Get JoyTag seeding status
   * Returns whether JoyTag tags have been seeded and counts
   */
  fastify.get('/tags/joytag-status', async (request, reply) => {
    try {
      const status = await getJoyTagSeedStatus();
      return status;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Preview JoyTag categorization
   * Shows how tags would be categorized without inserting
   */
  fastify.get('/tags/joytag-preview', async (request, reply) => {
    try {
      const preview = await previewJoyTagCategorization();
      return preview;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Seed all JoyTag tags into the database
   * Body: { dryRun?: boolean, skipExisting?: boolean, onlyCategories?: string[] }
   */
  fastify.post('/tags/seed-joytag', async (request, reply) => {
    const body = request.body as {
      dryRun?: boolean;
      skipExisting?: boolean;
      onlyCategories?: string[];
    } | undefined;

    const options = {
      dryRun: body?.dryRun ?? false,
      skipExisting: body?.skipExisting ?? true,
      onlyCategories: body?.onlyCategories,
    };

    try {
      console.log(`Starting JoyTag seeding (dryRun: ${options.dryRun})`);
      const result = await seedAllJoyTags(options);

      if (result.errors.length > 0) {
        return reply.status(500).send({
          error: 'Seeding completed with errors',
          result,
        });
      }

      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('JoyTag seeding failed:', message);
      return reply.status(500).send({ error: message });
    }
  });

  // ============================================
  // NAME STANDARDIZATION
  // ============================================

  // Standardize a single video's filename
  // POST /api/admin/videos/:id/standardize-name
  fastify.post('/videos/:id/standardize-name', async (request, reply) => {
    const { id } = request.params as { id: string };
    const videoId = parseInt(id);
    const { dryRun } = (request.body as { dryRun?: boolean }) || {};

    if (isNaN(videoId)) {
      return reply.status(400).send({ error: 'Invalid video ID' });
    }

    try {
      const { standardizeVideoName, previewStandardization } = await import('../services/nameStandardizer.js');

      if (dryRun) {
        const preview = await previewStandardization(videoId);
        return {
          dryRun: true,
          ...preview,
        };
      }

      const result = await standardizeVideoName(videoId);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Failed to standardize video ${videoId}:`, message);
      return reply.status(500).send({ error: message });
    }
  });

  // Bulk standardize video filenames
  // POST /api/admin/standardize-names
  // Body: { videoIds?: number[], directoryType?: string, dryRun?: boolean, limit?: number }
  fastify.post('/standardize-names', async (request, reply) => {
    const body = request.body as {
      videoIds?: number[];
      directoryType?: string;
      dryRun?: boolean;
      limit?: number;
    } | undefined;

    const { videoIds, directoryType, dryRun = false, limit = 100 } = body || {};

    try {
      const { standardizeVideoName, previewStandardization, isAlreadyStandardized } = await import('../services/nameStandardizer.js');

      // Build query for videos to process
      let videosQuery = db.select({
        id: schema.videos.id,
        filename: schema.videos.filename,
        path: schema.videos.path,
      }).from(schema.videos)
        .where(eq(schema.videos.isValid, true));

      if (videoIds && videoIds.length > 0) {
        videosQuery = videosQuery.where(
          and(
            eq(schema.videos.isValid, true),
            inArray(schema.videos.id, videoIds)
          )
        ) as typeof videosQuery;
      } else if (directoryType) {
        videosQuery = videosQuery.where(
          and(
            eq(schema.videos.isValid, true),
            eq(schema.videos.directoryType, directoryType as any)
          )
        ) as typeof videosQuery;
      }

      const videos = await videosQuery.limit(limit);

      // Filter to only videos that need standardization
      const videosToProcess = videos.filter(v => !isAlreadyStandardized(v.filename));

      const results: Array<{
        videoId: number;
        originalFilename: string;
        newFilename: string | null;
        renamed: boolean;
        error?: string;
      }> = [];

      for (const video of videosToProcess) {
        try {
          if (dryRun) {
            const preview = await previewStandardization(video.id);
            results.push({
              videoId: video.id,
              originalFilename: preview.originalFilename,
              newFilename: preview.newFilename,
              renamed: preview.wouldChange || false,
              error: preview.error,
            });
          } else {
            const result = await standardizeVideoName(video.id);
            results.push({
              videoId: video.id,
              originalFilename: result.originalFilename,
              newFilename: result.newFilename,
              renamed: result.renamed,
              error: result.error,
            });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          results.push({
            videoId: video.id,
            originalFilename: video.filename,
            newFilename: null,
            renamed: false,
            error: message,
          });
        }
      }

      const renamed = results.filter(r => r.renamed).length;
      const errors = results.filter(r => r.error).length;
      const skipped = videos.length - videosToProcess.length;

      return {
        dryRun,
        totalVideos: videos.length,
        alreadyStandardized: skipped,
        processed: videosToProcess.length,
        renamed,
        errors,
        results,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Bulk standardization failed:', message);
      return reply.status(500).send({ error: message });
    }
  });

  // ============================================
  // PERFORMER DISCREPANCIES
  // ============================================

  /**
   * Get all performer discrepancies with optional filters
   * GET /api/admin/discrepancies
   */
  fastify.get('/discrepancies', async (request, reply) => {
    const { status, type, limit = 50, offset = 0 } = request.query as {
      status?: string;
      type?: string;
      limit?: number;
      offset?: number;
    };

    try {
      const conditions: Parameters<typeof and>[0][] = [];

      if (status) {
        conditions.push(eq(schema.performerDiscrepancies.status, status as any));
      }
      if (type) {
        conditions.push(eq(schema.performerDiscrepancies.discrepancyType, type as any));
      }

      const discrepancies = await db.select({
        id: schema.performerDiscrepancies.id,
        videoId: schema.performerDiscrepancies.videoId,
        digestId: schema.performerDiscrepancies.digestId,
        parsedPerformerName: schema.performerDiscrepancies.parsedPerformerName,
        parsedMethod: schema.performerDiscrepancies.parsedMethod,
        parsedConfidence: schema.performerDiscrepancies.parsedConfidence,
        detectedPerformerId: schema.performerDiscrepancies.detectedPerformerId,
        detectedPerformerName: schema.performerDiscrepancies.detectedPerformerName,
        faceMatchConfidence: schema.performerDiscrepancies.faceMatchConfidence,
        faceSimilarity: schema.performerDiscrepancies.faceSimilarity,
        discrepancyType: schema.performerDiscrepancies.discrepancyType,
        status: schema.performerDiscrepancies.status,
        resolution: schema.performerDiscrepancies.resolution,
        adminNotes: schema.performerDiscrepancies.adminNotes,
        createdAt: schema.performerDiscrepancies.createdAt,
      })
        .from(schema.performerDiscrepancies)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(schema.performerDiscrepancies.createdAt))
        .limit(Number(limit))
        .offset(Number(offset));

      // Get total count
      const [{ total }] = await db.select({ total: count() })
        .from(schema.performerDiscrepancies)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      // Enrich with video and performer data
      const enrichedDiscrepancies = await Promise.all(
        discrepancies.map(async (d) => {
          const video = d.videoId ? await db.query.videos.findFirst({
            where: eq(schema.videos.id, d.videoId),
            columns: { filename: true, path: true },
          }) : null;

          const detectedPerformer = d.detectedPerformerId ? await db.query.performers.findFirst({
            where: eq(schema.performers.id, d.detectedPerformerId),
            columns: { name: true, primaryFaceId: true },
          }) : null;

          // Get face crop path if performer has a primary face
          let faceCropPath: string | null = null;
          if (detectedPerformer?.primaryFaceId) {
            const face = await db.query.performerFaces.findFirst({
              where: eq(schema.performerFaces.id, detectedPerformer.primaryFaceId),
              columns: { faceCropPath: true },
            });
            faceCropPath = face?.faceCropPath || null;
          }

          return {
            ...d,
            video: video || undefined,
            detectedPerformer: detectedPerformer ? {
              name: detectedPerformer.name,
              faceCropPath,
            } : undefined,
          };
        })
      );

      return { discrepancies: enrichedDiscrepancies, total };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Failed to fetch discrepancies:', message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Get discrepancy stats summary
   * GET /api/admin/discrepancies/stats
   */
  fastify.get('/discrepancies/stats', async (request, reply) => {
    try {
      const [pending] = await db.select({ count: count() })
        .from(schema.performerDiscrepancies)
        .where(eq(schema.performerDiscrepancies.status, 'pending'));

      const [resolved] = await db.select({ count: count() })
        .from(schema.performerDiscrepancies)
        .where(and(
          sql`${schema.performerDiscrepancies.status} != 'pending'`
        ));

      const byType = await db.select({
        type: schema.performerDiscrepancies.discrepancyType,
        count: count(),
      })
        .from(schema.performerDiscrepancies)
        .where(eq(schema.performerDiscrepancies.status, 'pending'))
        .groupBy(schema.performerDiscrepancies.discrepancyType);

      return {
        pending: pending.count,
        resolved: resolved.count,
        byType: byType.reduce((acc, { type, count }) => {
          acc[type] = count;
          return acc;
        }, {} as Record<string, number>),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Failed to fetch discrepancy stats:', message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Resolve a single discrepancy
   * PUT /api/admin/discrepancies/:id/resolve
   */
  fastify.put<{
    Params: { id: string };
    Body: { resolution: string; adminNotes?: string };
  }>('/discrepancies/:id/resolve', async (request, reply) => {
    const { id } = request.params;
    const discrepancyId = parseInt(id);
    const { resolution, adminNotes } = request.body;

    if (isNaN(discrepancyId)) {
      return reply.status(400).send({ error: 'Invalid discrepancy ID' });
    }

    const validResolutions = ['use_filename', 'use_face', 'create_alias', 'ignore', 'assign_face'];
    if (!validResolutions.includes(resolution)) {
      return reply.status(400).send({ error: 'Invalid resolution type' });
    }

    try {
      const discrepancy = await db.query.performerDiscrepancies.findFirst({
        where: eq(schema.performerDiscrepancies.id, discrepancyId),
      });

      if (!discrepancy) {
        return reply.status(404).send({ error: 'Discrepancy not found' });
      }

      // Apply resolution based on type
      if (resolution === 'use_filename' && discrepancy.parsedPerformerName && discrepancy.videoId) {
        // Update video performer field with parsed name
        await db.update(schema.videos)
          .set({ performer: discrepancy.parsedPerformerName })
          .where(eq(schema.videos.id, discrepancy.videoId));
      } else if (resolution === 'use_face' && discrepancy.detectedPerformerName && discrepancy.videoId) {
        // Update video performer field with detected performer name
        await db.update(schema.videos)
          .set({ performer: discrepancy.detectedPerformerName })
          .where(eq(schema.videos.id, discrepancy.videoId));
      }
      // create_alias and ignore don't need additional database changes

      // Update discrepancy status
      await db.update(schema.performerDiscrepancies)
        .set({
          status: 'confirmed',
          resolution: resolution as any,
          resolvedBy: (request as any).user?.id || null,
          resolvedAt: new Date(),
          adminNotes: adminNotes || null,
        })
        .where(eq(schema.performerDiscrepancies.id, discrepancyId));

      return { success: true, resolution };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Failed to resolve discrepancy ${discrepancyId}:`, message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Bulk resolve discrepancies
   * POST /api/admin/discrepancies/bulk-resolve
   */
  fastify.post<{
    Body: { ids: number[]; resolution: string };
  }>('/discrepancies/bulk-resolve', async (request, reply) => {
    const { ids, resolution } = request.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return reply.status(400).send({ error: 'No discrepancy IDs provided' });
    }

    const validResolutions = ['use_filename', 'use_face', 'create_alias', 'ignore', 'assign_face'];
    if (!validResolutions.includes(resolution)) {
      return reply.status(400).send({ error: 'Invalid resolution type' });
    }

    try {
      // Bulk update discrepancies
      await db.update(schema.performerDiscrepancies)
        .set({
          status: 'confirmed',
          resolution: resolution as any,
          resolvedBy: (request as any).user?.id || null,
          resolvedAt: new Date(),
        })
        .where(inArray(schema.performerDiscrepancies.id, ids));

      return { success: true, resolvedCount: ids.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Failed to bulk resolve discrepancies:', message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Delete a discrepancy
   * DELETE /api/admin/discrepancies/:id
   */
  fastify.delete('/discrepancies/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const discrepancyId = parseInt(id);

    if (isNaN(discrepancyId)) {
      return reply.status(400).send({ error: 'Invalid discrepancy ID' });
    }

    try {
      await db.delete(schema.performerDiscrepancies)
        .where(eq(schema.performerDiscrepancies.id, discrepancyId));

      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Failed to delete discrepancy ${discrepancyId}:`, message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Get unassigned faces from the same digest as a discrepancy
   * GET /api/admin/discrepancies/:id/faces
   */
  fastify.get<{
    Params: { id: string };
  }>('/discrepancies/:id/faces', async (request, reply) => {
    const { id } = request.params;
    const discrepancyId = parseInt(id);

    if (isNaN(discrepancyId)) {
      return reply.status(400).send({ error: 'Invalid discrepancy ID' });
    }

    try {
      const discrepancy = await db.query.performerDiscrepancies.findFirst({
        where: eq(schema.performerDiscrepancies.id, discrepancyId),
        columns: { digestId: true },
      });

      if (!discrepancy) {
        return reply.status(404).send({ error: 'Discrepancy not found' });
      }

      if (!discrepancy.digestId) {
        return { faces: [] };
      }

      const faces = await db.select({
        id: schema.performerFaces.id,
        faceCropPath: schema.performerFaces.faceCropPath,
        gender: schema.performerFaces.gender,
        age: schema.performerFaces.age,
        detectionScore: schema.performerFaces.detectionScore,
        frameTimestamp: schema.performerFaces.frameTimestamp,
      })
        .from(schema.performerFaces)
        .where(and(
          eq(schema.performerFaces.sourceDigestId, discrepancy.digestId),
          isNull(schema.performerFaces.performerId),
          eq(schema.performerFaces.status, 'pending'),
        ))
        .orderBy(asc(schema.performerFaces.frameTimestamp));

      return { faces };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Failed to fetch faces for discrepancy ${discrepancyId}:`, message);
      return reply.status(500).send({ error: message });
    }
  });

  /**
   * Assign an unassigned face to the parsed performer from a discrepancy
   * PUT /api/admin/discrepancies/:id/assign-face
   */
  fastify.put<{
    Params: { id: string };
    Body: { faceId: number };
  }>('/discrepancies/:id/assign-face', async (request, reply) => {
    const { id } = request.params;
    const discrepancyId = parseInt(id);
    const { faceId } = request.body;

    if (isNaN(discrepancyId)) {
      return reply.status(400).send({ error: 'Invalid discrepancy ID' });
    }

    if (!faceId || typeof faceId !== 'number') {
      return reply.status(400).send({ error: 'Invalid face ID' });
    }

    try {
      // Fetch the discrepancy
      const discrepancy = await db.query.performerDiscrepancies.findFirst({
        where: eq(schema.performerDiscrepancies.id, discrepancyId),
      });

      if (!discrepancy) {
        return reply.status(404).send({ error: 'Discrepancy not found' });
      }

      // Fetch the face
      const face = await db.query.performerFaces.findFirst({
        where: eq(schema.performerFaces.id, faceId),
      });

      if (!face) {
        return reply.status(404).send({ error: 'Face not found' });
      }

      if (face.performerId !== null) {
        return reply.status(400).send({ error: 'Face is already assigned to a performer' });
      }

      // Get-or-create performer from parsed name
      const detectedGender = face.gender as 0 | 1 | null;
      const { performerId, isNew } = await getOrCreatePerformerFromFilename(
        discrepancy.parsedPerformerName,
        detectedGender
      );

      // Assign face to performer
      await db.update(schema.performerFaces)
        .set({
          performerId,
          performerName: discrepancy.parsedPerformerName,
          status: 'assigned',
          matchConfidence: 1.0,
          isVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(schema.performerFaces.id, faceId));

      // Update performer face count
      const [{ faceCount }] = await db
        .select({ faceCount: count() })
        .from(schema.performerFaces)
        .where(eq(schema.performerFaces.performerId, performerId));

      await db.update(schema.performers)
        .set({ faceCount, updatedAt: new Date() })
        .where(eq(schema.performers.id, performerId));

      // Update centroid embedding
      await updatePerformerCentroid(performerId);

      // Mark discrepancy as resolved
      await db.update(schema.performerDiscrepancies)
        .set({
          status: 'confirmed',
          resolution: 'assign_face' as any,
          resolvedBy: (request as any).user?.id || null,
          resolvedAt: new Date(),
          adminNotes: `Assigned face #${faceId} to ${isNew ? 'new' : 'existing'} performer`,
        })
        .where(eq(schema.performerDiscrepancies.id, discrepancyId));

      // Get performer name for response
      const performer = await db.query.performers.findFirst({
        where: eq(schema.performers.id, performerId),
        columns: { name: true },
      });

      return {
        success: true,
        performerId,
        performerName: performer?.name || discrepancy.parsedPerformerName,
        isNewPerformer: isNew,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Failed to assign face for discrepancy ${discrepancyId}:`, message);
      return reply.status(500).send({ error: message });
    }
  });
}
