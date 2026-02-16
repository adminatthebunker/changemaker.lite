import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, count, sql } from 'drizzle-orm';
import { adminMiddleware, authMiddleware } from '../middleware/auth.js';
import { mkdir, unlink, stat, open } from 'fs/promises';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import { join, basename, extname } from 'path';
import { randomBytes, randomUUID } from 'crypto';
import { getVideoMetadata, generateThumbnail, validateVideo } from '../services/ffprobe.js';
import {
  createUser,
  authenticateUser,
  generateAccessToken,
  generateRefreshToken,
  validatePassword,
  isSmtpConfigured,
} from '../services/auth.js';
import {
  createEmailVerificationToken,
} from '../services/tokens.js';
import {
  sendVerificationEmail,
} from '../services/email.js';

const INBOX_PATH = process.env.INBOX_PATH || '/media/local/inbox';
const UPLOAD_INBOX_DIR = process.env.INBOX_DIR || '/app/data/inbox';
const THUMBNAILS_DIR = process.env.THUMBNAILS_DIR || '/app/data/thumbnails';
const DEFAULT_UPLOAD_LIMIT_MB = 5120; // 5 GB default

async function getUploadSizeLimitBytes(): Promise<number> {
  try {
    const setting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'upload_size_limit_mb'),
    });
    const mb = setting ? parseInt(setting.value) : DEFAULT_UPLOAD_LIMIT_MB;
    return mb * 1024 * 1024;
  } catch {
    return DEFAULT_UPLOAD_LIMIT_MB * 1024 * 1024;
  }
}

function formatSizeLimit(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb % 1 === 0 ? gb : gb.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

// Email validation regex (same as auth.ts)
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// Rate limiting (in-memory, same pattern as auth.ts)
const AUTH_RATE_LIMIT = 5;
const AUTH_RATE_WINDOW = 15 * 60 * 1000;
const portalRateLimits = new Map<string, { count: number; resetAt: number }>();

function checkPortalRateLimit(key: string): boolean {
  const now = Date.now();
  const record = portalRateLimits.get(key);

  if (!record || now > record.resetAt) {
    portalRateLimits.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW });
    return true;
  }

  if (record.count >= AUTH_RATE_LIMIT) {
    return false;
  }

  record.count++;
  return true;
}

// Clean up expired entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of portalRateLimits.entries()) {
    if (now > record.resetAt) {
      portalRateLimits.delete(key);
    }
  }
}, 60000);

function generateInviteCode(): string {
  return randomBytes(8).toString('hex').toUpperCase();
}

// Validate video content by checking magic bytes (same as uploads.ts)
function validateVideoContent(buffer: Buffer): { valid: boolean; type?: string } {
  if (buffer.length < 12) {
    return { valid: false };
  }

  // MP4: bytes 4-7 are 'ftyp'
  if (buffer[4] === 0x66 && buffer[5] === 0x74 &&
      buffer[6] === 0x79 && buffer[7] === 0x70) {
    return { valid: true, type: 'mp4' };
  }

  // WebM: starts with EBML header (1A 45 DF A3)
  if (buffer[0] === 0x1A && buffer[1] === 0x45 &&
      buffer[2] === 0xDF && buffer[3] === 0xA3) {
    return { valid: true, type: 'webm' };
  }

  // MOV: bytes 4-7 are 'moov' or 'mdat'
  if ((buffer[4] === 0x6D && buffer[5] === 0x6F && buffer[6] === 0x6F && buffer[7] === 0x76) ||
      (buffer[4] === 0x6D && buffer[5] === 0x64 && buffer[6] === 0x61 && buffer[7] === 0x74)) {
    return { valid: true, type: 'mov' };
  }

  return { valid: false };
}

// Validate invite code is usable
async function validateInvite(code: string): Promise<{ valid: boolean; invite?: typeof schema.uploadInvites.$inferSelect; error?: string }> {
  const invite = await db.query.uploadInvites.findFirst({
    where: eq(schema.uploadInvites.code, code),
  });

  if (!invite) {
    return { valid: false, error: 'Invalid invite code' };
  }

  if (invite.status !== 'active') {
    return { valid: false, error: 'This invite link is no longer active' };
  }

  if (invite.expiresAt && new Date() > invite.expiresAt) {
    // Auto-expire
    await db.update(schema.uploadInvites)
      .set({ status: 'expired' })
      .where(eq(schema.uploadInvites.id, invite.id));
    return { valid: false, error: 'This invite link has expired' };
  }

  if (invite.maxUploads && invite.uploadCount >= invite.maxUploads) {
    return { valid: false, error: 'This invite link has reached its upload limit' };
  }

  return { valid: true, invite };
}

export async function uploadPortalRoutes(fastify: FastifyInstance) {
  // Ensure directories exist
  try {
    await mkdir(INBOX_PATH, { recursive: true });
    await mkdir(UPLOAD_INBOX_DIR, { recursive: true });
  } catch {
    // May already exist
  }

  // ==========================================
  // Admin Endpoints
  // ==========================================

  // Create invite
  fastify.post('/invites', { preHandler: adminMiddleware }, async (request) => {
    const { label, maxUploads, expiresAt } = request.body as {
      label?: string;
      maxUploads?: number;
      expiresAt?: string;
    };

    const code = generateInviteCode();

    const [invite] = await db.insert(schema.uploadInvites).values({
      code,
      label: label || null,
      createdBy: request.user!.userId,
      status: 'active',
      maxUploads: maxUploads || null,
      uploadCount: 0,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      createdAt: new Date(),
    }).returning();

    return { success: true, invite };
  });

  // List all invites
  fastify.get('/invites', { preHandler: adminMiddleware }, async () => {
    const invites = await db.query.uploadInvites.findMany({
      orderBy: [desc(schema.uploadInvites.createdAt)],
    });

    return { data: invites };
  });

  // Get invite detail + its uploads
  fastify.get('/invites/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const inviteId = parseInt(id);

    const invite = await db.query.uploadInvites.findFirst({
      where: eq(schema.uploadInvites.id, inviteId),
    });

    if (!invite) {
      return reply.status(404).send({ error: 'Invite not found' });
    }

    // Get uploads made with this invite
    const uploads = await db
      .select({
        id: schema.userUploads.id,
        userId: schema.userUploads.userId,
        username: schema.users.username,
        filename: schema.userUploads.filename,
        originalFilename: schema.userUploads.originalFilename,
        fileSize: schema.userUploads.fileSize,
        status: schema.userUploads.status,
        createdAt: schema.userUploads.createdAt,
      })
      .from(schema.userUploads)
      .leftJoin(schema.users, eq(schema.userUploads.userId, schema.users.id))
      .where(eq(schema.userUploads.uploadInviteId, inviteId))
      .orderBy(desc(schema.userUploads.createdAt));

    return { invite, uploads };
  });

  // Update invite
  fastify.patch('/invites/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const inviteId = parseInt(id);
    const updates = request.body as {
      status?: string;
      label?: string;
      maxUploads?: number | null;
      expiresAt?: string | null;
    };

    const invite = await db.query.uploadInvites.findFirst({
      where: eq(schema.uploadInvites.id, inviteId),
    });

    if (!invite) {
      return reply.status(404).send({ error: 'Invite not found' });
    }

    const setData: Record<string, unknown> = {};
    if (updates.status !== undefined) setData.status = updates.status;
    if (updates.label !== undefined) setData.label = updates.label;
    if (updates.maxUploads !== undefined) setData.maxUploads = updates.maxUploads;
    if (updates.expiresAt !== undefined) setData.expiresAt = updates.expiresAt ? new Date(updates.expiresAt) : null;

    const [updated] = await db.update(schema.uploadInvites)
      .set(setData)
      .where(eq(schema.uploadInvites.id, inviteId))
      .returning();

    return { success: true, invite: updated };
  });

  // Delete invite
  fastify.delete('/invites/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const inviteId = parseInt(id);

    const invite = await db.query.uploadInvites.findFirst({
      where: eq(schema.uploadInvites.id, inviteId),
    });

    if (!invite) {
      return reply.status(404).send({ error: 'Invite not found' });
    }

    await db.delete(schema.uploadInvites).where(eq(schema.uploadInvites.id, inviteId));
    return { success: true };
  });

  // Admin direct upload to file inbox (streams to disk for large file support)
  fastify.post('/admin-upload', { preHandler: adminMiddleware }, async (request, reply) => {
    const maxFileSize = await getUploadSizeLimitBytes();
    const parts = request.parts();
    let originalFilename: string = 'upload.mp4';
    let destPath: string | null = null;
    let totalSize = 0;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        originalFilename = part.filename || 'upload.mp4';

        // Determine destination path, avoiding collisions
        destPath = join(INBOX_PATH, originalFilename);
        try {
          await stat(destPath);
          const ext = extname(originalFilename);
          const base = basename(originalFilename, ext);
          destPath = join(INBOX_PATH, `${base}_${Date.now()}${ext}`);
        } catch {
          // File doesn't exist, use original path
        }

        // Stream to disk with size checking
        const writeStream = createWriteStream(destPath);
        try {
          for await (const chunk of part.file) {
            totalSize += chunk.length;
            if (totalSize > maxFileSize) {
              writeStream.destroy();
              try { await unlink(destPath); } catch { /* ignore */ }
              return reply.status(413).send({ error: `File too large. Maximum size is ${formatSizeLimit(maxFileSize)}.` });
            }
            if (!writeStream.write(chunk)) {
              await new Promise<void>(resolve => writeStream.once('drain', resolve));
            }
          }
          await new Promise<void>((resolve, reject) => {
            writeStream.end(() => resolve());
            writeStream.on('error', reject);
          });
        } catch (err) {
          writeStream.destroy();
          try { await unlink(destPath); } catch { /* ignore */ }
          throw err;
        }
      }
    }

    if (!destPath || totalSize === 0) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    // Validate video content by reading first 12 bytes
    try {
      const fh = await open(destPath, 'r');
      const headerBuf = Buffer.alloc(12);
      await fh.read(headerBuf, 0, 12, 0);
      await fh.close();
      const validation = validateVideoContent(headerBuf);
      if (!validation.valid) {
        await unlink(destPath);
        return reply.status(400).send({ error: 'Invalid video file. Only MP4, WebM, and MOV formats are supported.' });
      }
    } catch {
      try { await unlink(destPath); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'Failed to validate file.' });
    }

    return {
      success: true,
      filename: basename(destPath),
      path: destPath,
      size: totalSize,
    };
  });

  // ==========================================
  // Portal Endpoints (Public/Auth)
  // ==========================================

  // Validate invite code (no auth required)
  fastify.get('/validate/:code', async (request, reply) => {
    const { code } = request.params as { code: string };
    const result = await validateInvite(code);

    if (!result.valid) {
      return reply.status(400).send({ valid: false, error: result.error });
    }

    const invite = result.invite!;
    const maxBytes = await getUploadSizeLimitBytes();
    return {
      valid: true,
      label: invite.label,
      remaining: invite.maxUploads ? invite.maxUploads - invite.uploadCount : null,
      expiresAt: invite.expiresAt,
      maxFileSizeMB: Math.round(maxBytes / (1024 * 1024)),
    };
  });

  // Portal login (rate limited)
  fastify.post('/auth/login', async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };

    const clientIp = request.ip || 'unknown';
    if (!checkPortalRateLimit(`portal-login:${clientIp}`)) {
      return reply.status(429).send({ error: 'Too many login attempts. Please try again later.' });
    }

    const result = await authenticateUser(email, password);

    if (!result.success || !result.user) {
      const statusCode = result.code === 'EMAIL_NOT_VERIFIED' ? 403 : 401;
      return reply.status(statusCode).send({
        error: result.error,
        code: result.code,
      });
    }

    const payload = {
      userId: result.user.id,
      username: result.user.username,
      role: result.user.role as 'admin' | 'user',
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    // Store refresh token
    await db.insert(schema.authTokens).values({
      userId: result.user.id,
      token: refreshToken,
      type: 'refresh',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdAt: new Date(),
    });

    return {
      success: true,
      accessToken,
      refreshToken,
      user: {
        id: result.user.id,
        username: result.user.username,
        status: result.user.status,
      },
    };
  });

  // Portal register (rate limited)
  fastify.post('/auth/register', async (request, reply) => {
    const { username, email, password } = request.body as {
      username: string;
      email: string;
      password: string;
    };

    const clientIp = request.ip || 'unknown';
    if (!checkPortalRateLimit(`portal-register:${clientIp}`)) {
      return reply.status(429).send({ error: 'Too many registration attempts. Please try again later.' });
    }

    // Validation
    if (!username || username.length < 3 || username.length > 30) {
      return reply.status(400).send({ error: 'Username must be 3-30 characters' });
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      return reply.status(400).send({ error: 'Username can only contain letters, numbers, underscores, and hyphens' });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return reply.status(400).send({ error: 'Valid email required' });
    }
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      return reply.status(400).send({ error: passwordValidation.error });
    }

    const result = await createUser(username, email, password);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    // Send verification email if SMTP is configured
    if (isSmtpConfigured() && result.userId) {
      const token = await createEmailVerificationToken(result.userId);
      await sendVerificationEmail(email, username, token);
    }

    return {
      success: true,
      message: isSmtpConfigured()
        ? 'Registration successful. Please check your email to verify your account.'
        : 'Registration successful. Please wait for admin approval.',
      requiresEmailVerification: isSmtpConfigured(),
    };
  });

  // Portal upload via invite (requires auth)
  fastify.post('/submit/:code', { preHandler: authMiddleware }, async (request, reply) => {
    const { code } = request.params as { code: string };
    const userId = request.user!.userId;

    // Validate invite
    const inviteResult = await validateInvite(code);
    if (!inviteResult.valid) {
      return reply.status(400).send({ error: inviteResult.error });
    }

    const invite = inviteResult.invite!;

    // Check user status
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user || user.status !== 'approved') {
      return reply.status(403).send({ error: 'Your account must be approved before uploading.' });
    }

    // Parse multipart - stream to disk
    const maxFileSize = await getUploadSizeLimitBytes();
    const parts = request.parts();
    let originalFilename: string | null = null;
    let filePath: string | null = null;
    let totalSize = 0;

    // Save to user inbox directory
    const userDir = join(UPLOAD_INBOX_DIR, userId.toString());
    await mkdir(userDir, { recursive: true });

    const uuid = randomUUID();
    // Use temp name, will validate after
    const tempFilename = `${uuid}.mp4`;
    const tempPath = join(userDir, tempFilename);

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        originalFilename = part.filename || null;

        // Stream to disk with size checking
        const writeStream = createWriteStream(tempPath);
        try {
          for await (const chunk of part.file) {
            totalSize += chunk.length;
            if (totalSize > maxFileSize) {
              writeStream.destroy();
              try { await unlink(tempPath); } catch { /* ignore */ }
              return reply.status(413).send({ error: `File too large. Maximum size is ${formatSizeLimit(maxFileSize)}.` });
            }
            if (!writeStream.write(chunk)) {
              await new Promise<void>(resolve => writeStream.once('drain', resolve));
            }
          }
          await new Promise<void>((resolve, reject) => {
            writeStream.end(() => resolve());
            writeStream.on('error', reject);
          });
        } catch (err) {
          writeStream.destroy();
          try { await unlink(tempPath); } catch { /* ignore */ }
          throw err;
        }
      }
    }

    if (totalSize === 0) {
      try { await unlink(tempPath); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    // Validate video content by reading first 12 bytes
    let contentType: string | undefined;
    try {
      const fh = await open(tempPath, 'r');
      const headerBuf = Buffer.alloc(12);
      await fh.read(headerBuf, 0, 12, 0);
      await fh.close();
      const contentValidation = validateVideoContent(headerBuf);
      if (!contentValidation.valid) {
        await unlink(tempPath);
        return reply.status(400).send({ error: 'Invalid video file. Only MP4, WebM, and MOV formats are supported.' });
      }
      contentType = contentValidation.type;
    } catch {
      try { await unlink(tempPath); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'Failed to validate file.' });
    }

    // Rename to correct extension if needed
    const extension = contentType === 'webm' ? 'webm' : 'mp4';
    const filename = `${uuid}.${extension}`;
    filePath = join(userDir, filename);
    if (tempPath !== filePath) {
      const { rename } = await import('fs/promises');
      await rename(tempPath, filePath);
    }

    try {
      // Validate the video
      const isValid = await validateVideo(filePath);
      if (!isValid) {
        await unlink(filePath);
        return reply.status(400).send({ error: 'Invalid or corrupted video file.' });
      }

      // Extract metadata
      const metadata = await getVideoMetadata(filePath);

      // Generate thumbnail
      const thumbnailFilename = `${uuid}_thumb.jpg`;
      const thumbnailPath = join(userDir, thumbnailFilename);
      await generateThumbnail(filePath, thumbnailPath, metadata.duration);

      // Create user upload record with invite link
      const [upload] = await db.insert(schema.userUploads).values({
        userId,
        filename,
        originalFilename,
        path: filePath,
        durationSeconds: metadata.duration,
        quality: metadata.quality,
        orientation: metadata.orientation,
        fileSize: metadata.fileSize,
        thumbnailPath,
        status: 'pending',
        uploadInviteId: invite.id,
        createdAt: new Date(),
      }).returning();

      // Increment invite upload count
      await db.update(schema.uploadInvites)
        .set({ uploadCount: sql`${schema.uploadInvites.uploadCount} + 1` })
        .where(eq(schema.uploadInvites.id, invite.id));

      return {
        success: true,
        upload: {
          id: upload.id,
          filename: upload.filename,
          originalFilename: upload.originalFilename,
          durationSeconds: upload.durationSeconds,
          quality: upload.quality,
          orientation: upload.orientation,
          fileSize: upload.fileSize,
          status: upload.status,
          createdAt: upload.createdAt,
        },
      };
    } catch (err) {
      try { await unlink(filePath); } catch { /* ignore */ }
      throw err;
    }
  });

  // Serve standalone upload portal page
  fastify.get('/page/:code', async (request, reply) => {
    const { code } = request.params as { code: string };

    reply.type('text/html');
    return getPortalHTML(code);
  });
}

function getPortalHTML(code: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Upload Portal</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #111827; color: #e5e7eb; min-height: 100vh;
      display: flex; align-items: center; justify-content: center;
      padding: 1rem;
    }
    .container { max-width: 480px; width: 100%; }
    .card {
      background: #1f2937; border-radius: 12px; padding: 2rem;
      box-shadow: 0 4px 24px rgba(0,0,0,0.3);
    }
    .card + .card { margin-top: 1rem; }
    h1 { font-size: 1.5rem; margin-bottom: 0.25rem; color: #fff; }
    .subtitle { color: #9ca3af; font-size: 0.875rem; margin-bottom: 1.5rem; }
    .badge { display: inline-block; background: #7c3aed; color: #fff; padding: 0.25rem 0.75rem; border-radius: 9999px; font-size: 0.75rem; font-weight: 600; margin-bottom: 1rem; }
    .tabs { display: flex; gap: 0; margin-bottom: 1.5rem; border-radius: 8px; overflow: hidden; border: 1px solid #374151; }
    .tab { flex: 1; padding: 0.625rem; text-align: center; cursor: pointer; background: #111827; color: #9ca3af; font-size: 0.875rem; font-weight: 500; border: none; transition: all 0.2s; }
    .tab.active { background: #7c3aed; color: #fff; }
    .tab:hover:not(.active) { background: #1f2937; }
    .form-group { margin-bottom: 1rem; }
    label { display: block; font-size: 0.875rem; color: #d1d5db; margin-bottom: 0.375rem; font-weight: 500; }
    input[type="text"], input[type="email"], input[type="password"] {
      width: 100%; padding: 0.625rem 0.75rem; background: #111827; border: 1px solid #374151;
      border-radius: 8px; color: #e5e7eb; font-size: 0.875rem; outline: none; transition: border-color 0.2s;
    }
    input:focus { border-color: #7c3aed; }
    .btn {
      width: 100%; padding: 0.75rem; background: #7c3aed; color: #fff; border: none;
      border-radius: 8px; font-size: 0.875rem; font-weight: 600; cursor: pointer; transition: background 0.2s;
    }
    .btn:hover { background: #6d28d9; }
    .btn:disabled { background: #4b5563; cursor: not-allowed; }
    .btn-secondary { background: #374151; }
    .btn-secondary:hover { background: #4b5563; }
    .drop-zone {
      border: 2px dashed #4b5563; border-radius: 12px; padding: 3rem 1.5rem;
      text-align: center; cursor: pointer; transition: all 0.2s;
    }
    .drop-zone:hover, .drop-zone.dragover { border-color: #7c3aed; background: rgba(124,58,237,0.05); }
    .drop-zone .icon { font-size: 2.5rem; margin-bottom: 0.75rem; }
    .drop-zone p { color: #9ca3af; font-size: 0.875rem; }
    .drop-zone .formats { color: #6b7280; font-size: 0.75rem; margin-top: 0.5rem; }
    .progress-bar { width: 100%; height: 6px; background: #374151; border-radius: 3px; overflow: hidden; margin-top: 1rem; }
    .progress-fill { height: 100%; background: #7c3aed; transition: width 0.3s; border-radius: 3px; }
    .alert { padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.875rem; margin-bottom: 1rem; }
    .alert-error { background: rgba(239,68,68,0.15); color: #fca5a5; border: 1px solid rgba(239,68,68,0.3); }
    .alert-success { background: rgba(34,197,94,0.15); color: #86efac; border: 1px solid rgba(34,197,94,0.3); }
    .alert-warning { background: rgba(234,179,8,0.15); color: #fde047; border: 1px solid rgba(234,179,8,0.3); }
    .upload-item { display: flex; align-items: center; justify-content: space-between; padding: 0.75rem; background: #111827; border-radius: 8px; margin-top: 0.75rem; font-size: 0.875rem; }
    .upload-item .name { color: #d1d5db; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 60%; }
    .upload-item .status { font-size: 0.75rem; padding: 0.25rem 0.5rem; border-radius: 4px; }
    .status-pending { background: #854d0e; color: #fde047; }
    .status-success { background: #166534; color: #86efac; }
    .status-error { background: #991b1b; color: #fca5a5; }
    .remaining { color: #9ca3af; font-size: 0.8rem; text-align: center; margin-top: 0.5rem; }
    .hidden { display: none; }
    .loading { display: inline-block; width: 1rem; height: 1rem; border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff; border-radius: 50%; animation: spin 0.6s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .logout-btn { background: none; border: none; color: #9ca3af; cursor: pointer; font-size: 0.8rem; text-decoration: underline; }
    .logout-btn:hover { color: #e5e7eb; }
    .user-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
    .user-bar .user-info { font-size: 0.875rem; color: #d1d5db; }
  </style>
</head>
<body>
  <div class="container">
    <!-- Error state -->
    <div id="error-view" class="card hidden">
      <h1>Upload Portal</h1>
      <div class="alert alert-error" id="error-message"></div>
    </div>

    <!-- Loading state -->
    <div id="loading-view" class="card" style="text-align:center; padding:3rem;">
      <div class="loading" style="width:2rem; height:2rem; border-width:3px;"></div>
      <p style="margin-top:1rem; color:#9ca3af;">Validating invite...</p>
    </div>

    <!-- Auth view -->
    <div id="auth-view" class="card hidden">
      <h1>Upload Portal</h1>
      <div id="invite-label-auth" class="subtitle"></div>

      <div class="tabs">
        <button class="tab active" onclick="switchAuthTab('login')">Login</button>
        <button class="tab" onclick="switchAuthTab('register')">Register</button>
      </div>

      <div id="auth-error" class="alert alert-error hidden"></div>
      <div id="auth-success" class="alert alert-success hidden"></div>

      <!-- Login form -->
      <form id="login-form" onsubmit="handleLogin(event)">
        <div class="form-group">
          <label for="login-email">Email</label>
          <input type="email" id="login-email" required placeholder="you@example.com">
        </div>
        <div class="form-group">
          <label for="login-password">Password</label>
          <input type="password" id="login-password" required placeholder="Your password">
        </div>
        <button type="submit" class="btn" id="login-btn">Login</button>
      </form>

      <!-- Register form -->
      <form id="register-form" class="hidden" onsubmit="handleRegister(event)">
        <div class="form-group">
          <label for="reg-username">Username</label>
          <input type="text" id="reg-username" required placeholder="3-30 characters" minlength="3" maxlength="30">
        </div>
        <div class="form-group">
          <label for="reg-email">Email</label>
          <input type="email" id="reg-email" required placeholder="you@example.com">
        </div>
        <div class="form-group">
          <label for="reg-password">Password</label>
          <input type="password" id="reg-password" required placeholder="12+ chars, upper, lower, digit" minlength="12">
        </div>
        <button type="submit" class="btn" id="register-btn">Create Account</button>
      </form>
    </div>

    <!-- Upload view -->
    <div id="upload-view" class="card hidden">
      <div class="user-bar">
        <span class="user-info">Logged in as <strong id="username-display"></strong></span>
        <button class="logout-btn" onclick="handleLogout()">Logout</button>
      </div>

      <h1>Upload Portal</h1>
      <div id="invite-label-upload" class="subtitle"></div>
      <div id="remaining-count" class="remaining hidden"></div>

      <div id="upload-error" class="alert alert-error hidden"></div>

      <div id="drop-zone" class="drop-zone"
        ondragover="event.preventDefault(); this.classList.add('dragover')"
        ondragleave="this.classList.remove('dragover')"
        ondrop="handleDrop(event)"
        onclick="document.getElementById('file-input').click()">
        <div class="icon">&#128228;</div>
        <p>Drag & drop a video file here, or click to browse</p>
        <p class="formats" id="format-hint">MP4, WebM, MOV</p>
      </div>
      <input type="file" id="file-input" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" class="hidden" onchange="handleFileSelect(event)">

      <div id="upload-progress" class="hidden">
        <div class="progress-bar">
          <div class="progress-fill" id="progress-fill" style="width:0%"></div>
        </div>
        <p style="text-align:center; margin-top:0.5rem; font-size:0.8rem; color:#9ca3af;" id="progress-text">Uploading...</p>
      </div>

      <div id="upload-history"></div>
    </div>

    <!-- Pending approval state -->
    <div id="pending-view" class="card hidden">
      <h1>Upload Portal</h1>
      <div class="alert alert-warning">
        Your account is pending admin approval. Please check back later.
      </div>
      <button class="btn btn-secondary" onclick="handleLogout()" style="margin-top:1rem;">Logout</button>
    </div>
  </div>

  <script>
    const INVITE_CODE = '${code}';
    const API_BASE = window.location.origin + '/api/upload-portal';
    let inviteInfo = null;

    // Init
    (async function init() {
      try {
        const res = await fetch(API_BASE + '/validate/' + INVITE_CODE);
        const data = await res.json();

        if (!data.valid) {
          showError(data.error || 'Invalid invite');
          return;
        }

        inviteInfo = data;
        document.getElementById('loading-view').classList.add('hidden');

        // Check for stored token
        const token = localStorage.getItem('portal_token');
        const username = localStorage.getItem('portal_username');
        if (token && username) {
          showUploadView(username);
        } else {
          showAuthView();
        }
      } catch (e) {
        showError('Failed to validate invite link');
      }
    })();

    function showError(msg) {
      document.getElementById('loading-view').classList.add('hidden');
      document.getElementById('error-view').classList.remove('hidden');
      document.getElementById('error-message').textContent = msg;
    }

    function showAuthView() {
      document.querySelectorAll('.card').forEach(c => c.classList.add('hidden'));
      document.getElementById('auth-view').classList.remove('hidden');
      const labelEl = document.getElementById('invite-label-auth');
      if (inviteInfo && inviteInfo.label) {
        labelEl.textContent = inviteInfo.label;
      } else {
        labelEl.textContent = 'Login or create an account to upload';
      }
    }

    function showUploadView(username) {
      document.querySelectorAll('.card').forEach(c => c.classList.add('hidden'));
      document.getElementById('upload-view').classList.remove('hidden');
      document.getElementById('username-display').textContent = username;
      const labelEl = document.getElementById('invite-label-upload');
      if (inviteInfo && inviteInfo.label) {
        labelEl.textContent = inviteInfo.label;
      }
      updateRemainingCount();
    }

    function showPendingView() {
      document.querySelectorAll('.card').forEach(c => c.classList.add('hidden'));
      document.getElementById('pending-view').classList.remove('hidden');
    }

    function getMaxSizeLabel() {
      if (!inviteInfo || !inviteInfo.maxFileSizeMB) return 'Max 5 GB';
      const mb = inviteInfo.maxFileSizeMB;
      if (mb >= 1024) return 'Max ' + (mb / 1024) + ' GB';
      return 'Max ' + mb + ' MB';
    }

    function updateRemainingCount() {
      const el = document.getElementById('remaining-count');
      if (inviteInfo && inviteInfo.remaining !== null && inviteInfo.remaining !== undefined) {
        el.textContent = inviteInfo.remaining + ' upload' + (inviteInfo.remaining !== 1 ? 's' : '') + ' remaining';
        el.classList.remove('hidden');
      }
      const fmtEl = document.getElementById('format-hint');
      if (fmtEl) fmtEl.textContent = 'MP4, WebM, MOV - ' + getMaxSizeLabel();
    }

    function switchAuthTab(tab) {
      document.querySelectorAll('.tabs .tab').forEach(t => t.classList.remove('active'));
      event.target.classList.add('active');
      document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
      document.getElementById('register-form').classList.toggle('hidden', tab !== 'register');
      document.getElementById('auth-error').classList.add('hidden');
      document.getElementById('auth-success').classList.add('hidden');
    }

    async function handleLogin(e) {
      e.preventDefault();
      const btn = document.getElementById('login-btn');
      const errEl = document.getElementById('auth-error');
      btn.disabled = true;
      btn.innerHTML = '<span class="loading"></span>';
      errEl.classList.add('hidden');

      try {
        const res = await fetch(API_BASE + '/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: document.getElementById('login-email').value,
            password: document.getElementById('login-password').value,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          errEl.textContent = data.error || 'Login failed';
          errEl.classList.remove('hidden');
          return;
        }

        localStorage.setItem('portal_token', data.accessToken);
        localStorage.setItem('portal_refresh', data.refreshToken);
        localStorage.setItem('portal_username', data.user.username);

        if (data.user.status === 'pending') {
          showPendingView();
        } else {
          showUploadView(data.user.username);
        }
      } catch (err) {
        errEl.textContent = 'Network error. Please try again.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Login';
      }
    }

    async function handleRegister(e) {
      e.preventDefault();
      const btn = document.getElementById('register-btn');
      const errEl = document.getElementById('auth-error');
      const successEl = document.getElementById('auth-success');
      btn.disabled = true;
      btn.innerHTML = '<span class="loading"></span>';
      errEl.classList.add('hidden');
      successEl.classList.add('hidden');

      try {
        const res = await fetch(API_BASE + '/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: document.getElementById('reg-username').value,
            email: document.getElementById('reg-email').value,
            password: document.getElementById('reg-password').value,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          errEl.textContent = data.error || 'Registration failed';
          errEl.classList.remove('hidden');
          return;
        }

        successEl.textContent = data.message;
        successEl.classList.remove('hidden');
        // Switch to login tab
        document.querySelectorAll('.tabs .tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tabs .tab')[0].classList.add('active');
        document.getElementById('register-form').classList.add('hidden');
        document.getElementById('login-form').classList.remove('hidden');
      } catch (err) {
        errEl.textContent = 'Network error. Please try again.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create Account';
      }
    }

    function handleLogout() {
      localStorage.removeItem('portal_token');
      localStorage.removeItem('portal_refresh');
      localStorage.removeItem('portal_username');
      showAuthView();
    }

    function handleDrop(e) {
      e.preventDefault();
      e.currentTarget.classList.remove('dragover');
      const files = e.dataTransfer.files;
      if (files.length > 0) uploadFile(files[0]);
    }

    function handleFileSelect(e) {
      const files = e.target.files;
      if (files.length > 0) uploadFile(files[0]);
      e.target.value = '';
    }

    async function uploadFile(file) {
      const errEl = document.getElementById('upload-error');
      errEl.classList.add('hidden');

      // Validate file type
      const validTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
      const validExts = ['.mp4', '.webm', '.mov'];
      const ext = file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
      if (!validTypes.includes(file.type) && !validExts.includes(ext)) {
        errEl.textContent = 'Invalid file type. Only MP4, WebM, and MOV are supported.';
        errEl.classList.remove('hidden');
        return;
      }

      var maxBytes = (inviteInfo && inviteInfo.maxFileSizeMB) ? inviteInfo.maxFileSizeMB * 1024 * 1024 : 5 * 1024 * 1024 * 1024;
      if (file.size > maxBytes) {
        errEl.textContent = 'File too large. ' + getMaxSizeLabel() + '.';
        errEl.classList.remove('hidden');
        return;
      }

      const token = localStorage.getItem('portal_token');
      if (!token) {
        showAuthView();
        return;
      }

      // Show progress
      const progressEl = document.getElementById('upload-progress');
      const progressFill = document.getElementById('progress-fill');
      const progressText = document.getElementById('progress-text');
      progressEl.classList.remove('hidden');
      progressFill.style.width = '0%';
      progressText.textContent = 'Uploading...';

      const formData = new FormData();
      formData.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', API_BASE + '/submit/' + INVITE_CODE);
      xhr.setRequestHeader('Authorization', 'Bearer ' + token);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          progressFill.style.width = pct + '%';
          progressText.textContent = pct + '% uploaded';
        }
      };

      xhr.onload = () => {
        progressEl.classList.add('hidden');
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status === 200 && data.success) {
            addUploadItem(file.name, 'success');
            if (inviteInfo && inviteInfo.remaining !== null) {
              inviteInfo.remaining--;
              updateRemainingCount();
            }
          } else {
            if (xhr.status === 401) {
              // Token expired
              localStorage.removeItem('portal_token');
              showAuthView();
              return;
            }
            errEl.textContent = data.error || 'Upload failed';
            errEl.classList.remove('hidden');
            addUploadItem(file.name, 'error');
          }
        } catch {
          errEl.textContent = 'Upload failed';
          errEl.classList.remove('hidden');
          addUploadItem(file.name, 'error');
        }
      };

      xhr.onerror = () => {
        progressEl.classList.add('hidden');
        errEl.textContent = 'Network error. Please try again.';
        errEl.classList.remove('hidden');
        addUploadItem(file.name, 'error');
      };

      xhr.send(formData);
    }

    function addUploadItem(name, status) {
      const container = document.getElementById('upload-history');
      const div = document.createElement('div');
      div.className = 'upload-item';
      div.innerHTML =
        '<span class="name">' + escapeHtml(name) + '</span>' +
        '<span class="status status-' + status + '">' + (status === 'success' ? 'Pending Review' : 'Failed') + '</span>';
      container.prepend(div);
    }

    function escapeHtml(str) {
      const div = document.createElement('div');
      div.textContent = str;
      return div.innerHTML;
    }
  </script>
</body>
</html>`;
}
