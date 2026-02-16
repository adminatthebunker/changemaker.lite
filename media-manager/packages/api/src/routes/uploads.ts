import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, count, inArray } from 'drizzle-orm';
import { trustedUserMiddleware, approvedUserMiddleware } from '../middleware/auth.js';
import { mkdir, unlink, rename, copyFile, open } from 'fs/promises';
import { createWriteStream } from 'fs';
import { join, basename } from 'path';
import { randomUUID } from 'crypto';
import { getVideoMetadata, generateThumbnail, validateVideo } from '../services/ffprobe.js';
import { autoTagPublicMediaWithPerformers } from './faces.js';

const INBOX_DIR = process.env.INBOX_DIR
  ? process.env.INBOX_DIR
  : '/app/data/inbox';

const CURATED_DIR = process.env.CURATED_DIR
  ? process.env.CURATED_DIR
  : '/media/public/curated';

const QUICKIES_DIR = process.env.QUICKIES_PATH
  ? process.env.QUICKIES_PATH
  : '/media/quickies';

const THUMBNAILS_DIR = process.env.THUMBNAILS_DIR
  ? process.env.THUMBNAILS_DIR
  : '/app/data/thumbnails';

// Validate video content by checking magic bytes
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

  // MOV: bytes 4-7 are 'ftyp' or 'moov' or 'mdat'
  if ((buffer[4] === 0x6D && buffer[5] === 0x6F && buffer[6] === 0x6F && buffer[7] === 0x76) || // moov
      (buffer[4] === 0x6D && buffer[5] === 0x64 && buffer[6] === 0x61 && buffer[7] === 0x74)) { // mdat
    return { valid: true, type: 'mov' };
  }

  return { valid: false };
}

async function ensureUserInboxDir(userId: number): Promise<string> {
  const userDir = join(INBOX_DIR, userId.toString());
  await mkdir(userDir, { recursive: true });
  return userDir;
}

async function ensureThumbnailsDir(): Promise<string> {
  await mkdir(THUMBNAILS_DIR, { recursive: true });
  return THUMBNAILS_DIR;
}

export async function uploadsRoutes(fastify: FastifyInstance) {
  // Ensure directories exist
  try {
    await mkdir(INBOX_DIR, { recursive: true });
    await mkdir(CURATED_DIR, { recursive: true });
  } catch {
    // Directories may already exist
  }

  // ==========================================
  // User Upload Routes
  // ==========================================

  // Upload a video (trusted users only)
  fastify.post('/', { preHandler: trustedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;

    // Get the user's upload settings
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const maxDuration = user.maxUploadDurationSeconds || 60;

    // Get configurable upload size limit from app settings
    const sizeSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'upload_size_limit_mb'),
    });
    const maxFileSize = (sizeSetting ? parseInt(sizeSetting.value) : 5120) * 1024 * 1024;

    // Parse multipart data - stream file to disk for large file support
    const parts = request.parts();
    let originalFilename: string | null = null;
    let suggestedTagIds: number[] = [];
    let destination: 'curated' | 'quickies' = 'curated';
    let totalSize = 0;

    const uuid = randomUUID();
    const userInboxDir = await ensureUserInboxDir(userId);
    const tempPath = join(userInboxDir, `${uuid}.mp4`);
    let fileReceived = false;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        fileReceived = true;
        originalFilename = part.filename || null;

        const writeStream = createWriteStream(tempPath);
        try {
          for await (const chunk of part.file) {
            totalSize += chunk.length;
            if (totalSize > maxFileSize) {
              writeStream.destroy();
              try { await unlink(tempPath); } catch { /* ignore */ }
              const limitGB = maxFileSize / (1024 * 1024 * 1024);
              const limitLabel = limitGB >= 1 ? `${limitGB} GB` : `${Math.round(maxFileSize / (1024 * 1024))} MB`;
              return reply.status(413).send({ error: `File too large. Maximum size is ${limitLabel}.` });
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
      } else if (part.type === 'field' && part.fieldname === 'suggestedTagIds') {
        const tagValue = part.value as string;
        try {
          if (tagValue.startsWith('[')) {
            suggestedTagIds = JSON.parse(tagValue);
          } else {
            suggestedTagIds = tagValue.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
          }
        } catch {
          // Ignore parse errors
        }
      } else if (part.type === 'field' && part.fieldname === 'destination') {
        const destValue = part.value as string;
        if (destValue === 'quickies' || destValue === 'curated') {
          destination = destValue;
        }
      }
    }

    if (!fileReceived) {
      try { await unlink(tempPath); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    // Validate video content by reading first 12 bytes from disk
    const fh = await open(tempPath, 'r');
    const headerBuf = Buffer.alloc(12);
    await fh.read(headerBuf, 0, 12, 0);
    await fh.close();

    const validation = validateVideoContent(headerBuf);
    if (!validation.valid) {
      await unlink(tempPath);
      return reply.status(400).send({ error: 'Invalid video file. Only MP4, WebM, and MOV formats are supported.' });
    }

    // Rename to correct extension
    const extension = validation.type === 'webm' ? 'webm' : 'mp4';
    const filename = `${uuid}.${extension}`;
    const filePath = join(userInboxDir, filename);
    if (tempPath !== filePath) {
      const { rename: fsRename } = await import('fs/promises');
      await fsRename(tempPath, filePath);
    }

    try {
      // Validate the video can be decoded
      const isValid = await validateVideo(filePath);
      if (!isValid) {
        await unlink(filePath);
        return reply.status(400).send({ error: 'Invalid or corrupted video file.' });
      }

      // Extract metadata
      const metadata = await getVideoMetadata(filePath);

      // Check duration limit - quickies are always max 60s
      const effectiveMaxDuration = destination === 'quickies'
        ? Math.min(maxDuration, 60)
        : maxDuration;

      if (metadata.duration > effectiveMaxDuration) {
        await unlink(filePath);
        const limitType = destination === 'quickies' ? 'Quickies maximum is 60 seconds' : `Maximum duration is ${maxDuration} seconds`;
        return reply.status(400).send({
          error: `Video exceeds duration limit. ${limitType}. Your video is ${Math.round(metadata.duration)} seconds.`,
        });
      }

      // Generate thumbnail
      const thumbnailFilename = `${uuid}_thumb.jpg`;
      const thumbnailPath = join(userInboxDir, thumbnailFilename);
      await generateThumbnail(filePath, thumbnailPath, metadata.duration);

      // Create database record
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
        createdAt: new Date(),
      }).returning();

      // Save suggested tags if provided
      if (suggestedTagIds.length > 0) {
        // Validate that all tag IDs exist
        const existingTags = await db.select({ id: schema.tags.id })
          .from(schema.tags)
          .where(inArray(schema.tags.id, suggestedTagIds));

        const validTagIds = existingTags.map(t => t.id);

        if (validTagIds.length > 0) {
          await db.insert(schema.userUploadSuggestedTags).values(
            validTagIds.map(tagId => ({
              uploadId: upload.id,
              tagId,
              suggestedAt: new Date(),
            }))
          );
        }
      }

      // If auto-accept is enabled, automatically approve
      if (user.autoAcceptUploads) {
        // This would trigger the approval flow
        // For now, we'll leave it as pending and let the admin routes handle auto-approval
        // Or we could call the approval logic here directly
        fastify.log.info(`Auto-accept enabled for user ${userId}, upload ${upload.id} will be auto-approved to ${destination}`);

        // Trigger auto-approval with destination
        try {
          await autoApproveUpload(upload.id, userId, destination);
        } catch (err) {
          fastify.log.error(`Auto-approval failed for upload ${upload.id}:`, err);
          // Continue with pending status if auto-approval fails
        }
      }

      // Refresh the upload to get latest status
      const refreshedUpload = await db.query.userUploads.findFirst({
        where: eq(schema.userUploads.id, upload.id),
      });

      return {
        success: true,
        upload: {
          id: refreshedUpload!.id,
          filename: refreshedUpload!.filename,
          originalFilename: refreshedUpload!.originalFilename,
          durationSeconds: refreshedUpload!.durationSeconds,
          quality: refreshedUpload!.quality,
          orientation: refreshedUpload!.orientation,
          fileSize: refreshedUpload!.fileSize,
          status: refreshedUpload!.status,
          createdAt: refreshedUpload!.createdAt,
        },
      };
    } catch (err) {
      // Clean up the file if something went wrong
      try {
        await unlink(filePath);
      } catch {
        // Ignore cleanup errors
      }
      throw err;
    }
  });

  // List user's own uploads
  fastify.get('/my', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;
    const query = request.query as { status?: string; limit?: string; offset?: string };

    const limit = Math.min(parseInt(query.limit || '20'), 100);
    const offset = parseInt(query.offset || '0');

    let whereClause = eq(schema.userUploads.userId, userId);

    if (query.status && ['pending', 'approved', 'rejected'].includes(query.status)) {
      whereClause = and(
        whereClause,
        eq(schema.userUploads.status, query.status as 'pending' | 'approved' | 'rejected')
      )!;
    }

    const uploads = await db.query.userUploads.findMany({
      where: whereClause,
      orderBy: [desc(schema.userUploads.createdAt)],
      limit,
      offset,
    });

    const [{ total }] = await db
      .select({ total: count() })
      .from(schema.userUploads)
      .where(whereClause);

    return {
      data: uploads.map(u => ({
        id: u.id,
        filename: u.filename,
        originalFilename: u.originalFilename,
        durationSeconds: u.durationSeconds,
        quality: u.quality,
        orientation: u.orientation,
        fileSize: u.fileSize,
        thumbnailPath: u.thumbnailPath ? `/inbox/${userId}/${basename(u.thumbnailPath)}` : null,
        status: u.status,
        reviewNotes: u.reviewNotes,
        publicMediaId: u.publicMediaId,
        createdAt: u.createdAt,
      })),
      total,
    };
  });

  // Delete own upload (pending, approved, or rejected)
  fastify.delete('/:id', { preHandler: trustedUserMiddleware }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = request.params as { id: string };
    const uploadId = parseInt(id);

    const upload = await db.query.userUploads.findFirst({
      where: and(
        eq(schema.userUploads.id, uploadId),
        eq(schema.userUploads.userId, userId),
      ),
    });

    if (!upload) {
      return reply.status(404).send({ error: 'Upload not found' });
    }

    // Handle pending uploads: delete inbox files + record
    if (upload.status === 'pending') {
      try {
        await unlink(upload.path);
        if (upload.thumbnailPath) {
          await unlink(upload.thumbnailPath);
        }
      } catch {
        // Files may already be deleted
      }

      await db.delete(schema.userUploads).where(eq(schema.userUploads.id, uploadId));
      return { success: true, type: 'pending' };
    }

    // Handle approved uploads: delete publicMedia + its files + record
    if (upload.status === 'approved' && upload.publicMediaId) {
      const publicMedia = await db.query.publicMedia.findFirst({
        where: eq(schema.publicMedia.id, upload.publicMediaId),
      });

      if (publicMedia) {
        // Delete physical video file
        try {
          await unlink(publicMedia.path);
        } catch {
          fastify.log.warn(`File not found for deletion: ${publicMedia.path}`);
        }

        // Delete thumbnail if exists
        if (publicMedia.thumbnailPath) {
          try {
            await unlink(publicMedia.thumbnailPath);
          } catch {
            // Thumbnail deletion is non-fatal
          }
        }

        // Delete from publicMedia (cascade handles upvotes, comments, views, playlistVideos, etc.)
        await db.delete(schema.publicMedia)
          .where(eq(schema.publicMedia.id, upload.publicMediaId));
      }

      // Delete the userUpload record
      await db.delete(schema.userUploads).where(eq(schema.userUploads.id, uploadId));
      return { success: true, type: 'approved' };
    }

    // Handle rejected uploads: just delete the record (files were cleaned up or never moved)
    if (upload.status === 'rejected') {
      // Try to clean up any remaining inbox files
      try {
        await unlink(upload.path);
        if (upload.thumbnailPath) {
          await unlink(upload.thumbnailPath);
        }
      } catch {
        // Files may already be deleted
      }

      await db.delete(schema.userUploads).where(eq(schema.userUploads.id, uploadId));
      return { success: true, type: 'rejected' };
    }

    // Fallback for approved uploads without publicMediaId (edge case)
    await db.delete(schema.userUploads).where(eq(schema.userUploads.id, uploadId));
    return { success: true, type: 'approved' };
  });

  // Get user's upload settings/info
  fastify.get('/settings', { preHandler: approvedUserMiddleware }, async (request) => {
    const userId = request.user!.userId;

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: {
        isTrusted: true,
        maxUploadDurationSeconds: true,
        autoAcceptUploads: true,
      },
    });

    if (!user) {
      return { isTrusted: false, maxUploadDurationSeconds: 60, autoAcceptUploads: false };
    }

    return {
      isTrusted: user.isTrusted || false,
      maxUploadDurationSeconds: user.maxUploadDurationSeconds || 60,
      autoAcceptUploads: user.autoAcceptUploads || false,
    };
  });
}

// Auto-approve upload helper function
async function autoApproveUpload(
  uploadId: number,
  adminUserId: number,
  destination: 'curated' | 'quickies' = 'curated'
): Promise<void> {
  const upload = await db.query.userUploads.findFirst({
    where: eq(schema.userUploads.id, uploadId),
  });

  if (!upload || upload.status !== 'pending') {
    return;
  }

  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, upload.userId),
  });

  if (!user) {
    return;
  }

  // Determine destination directory based on destination parameter
  const destDir = destination === 'quickies' ? QUICKIES_DIR : CURATED_DIR;

  // Find or create user's playlist (only for curated uploads)
  let playlist = null;
  if (destination === 'curated') {
    playlist = await db.query.playlists.findFirst({
      where: eq(schema.playlists.id, user.defaultPlaylistId || -1),
    });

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
  }

  // Move file to destination directory
  const newFilename = upload.originalFilename || upload.filename;
  const newPath = join(destDir, newFilename);

  // Copy the file (use copy instead of rename to handle cross-filesystem moves)
  await copyFile(upload.path, newPath);

  // Move thumbnail to thumbnails dir
  let newThumbnailPath: string | null = null;
  if (upload.thumbnailPath) {
    await ensureThumbnailsDir();
    const thumbFilename = basename(upload.thumbnailPath);
    newThumbnailPath = join(THUMBNAILS_DIR, thumbFilename);
    await copyFile(upload.thumbnailPath, newThumbnailPath);
  }

  // Create public media entry with uploaderId for quickies
  const [publicMedia] = await db.insert(schema.publicMedia).values({
    path: newPath,
    filename: newFilename,
    category: destination,
    durationSeconds: upload.durationSeconds,
    quality: upload.quality,
    orientation: upload.orientation,
    thumbnailPath: newThumbnailPath,
    createdAt: new Date(),
    uploaderId: destination === 'quickies' ? upload.userId : null, // Track uploader for quickies
  }).returning();

  // Auto-tag with performers from digest (if any)
  try {
    await autoTagPublicMediaWithPerformers(publicMedia.id, upload.path);
  } catch (perfTagErr) {
    console.warn('Auto-tagging performers failed:', perfTagErr);
  }

  // Add to user's playlist (only for curated)
  if (playlist) {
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
  }

  // Update upload record
  await db.update(schema.userUploads)
    .set({
      status: 'approved',
      reviewedBy: adminUserId,
      reviewedAt: new Date(),
      publicMediaId: publicMedia.id,
      reviewNotes: `Auto-approved to ${destination}`,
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
}

// Export for use in admin routes
export { autoApproveUpload };
