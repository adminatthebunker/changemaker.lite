import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import { videosRoutes } from './routes/videos.js';
import { jobsRoutes } from './routes/jobs.js';
import { compilationsRoutes } from './routes/compilations.js';
import { scriptsRoutes } from './routes/scripts.js';
import { publicRoutes } from './routes/public.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { playlistRoutes } from './routes/playlists.js';
import { adsRoutes } from './routes/ads.js';
import { reactionsRoutes } from './routes/reactions.js';
import { friendsRoutes } from './routes/friends.js';
import { uploadsRoutes } from './routes/uploads.js';
import { tagsRoutes } from './routes/tags.js';
import { digestsRoutes } from './routes/digests.js';
import quickiesRoutes from './routes/quickies.js';
import { watchPartyRoutes } from './routes/watchParty.js';
import { tagGenerationRoutes } from './routes/tagGeneration.js';
import { ollamaRoutes } from './routes/ollama.js';
import { pipelineRoutes } from './routes/pipelines.js';
import paymentsRoutes from './routes/payments.js';
import { facesRoutes } from './routes/faces.js';
import { notificationsRoutes } from './routes/notifications.js';
import { uploadPortalRoutes } from './routes/uploadPortal.js';
import { porndbRoutes } from './routes/porndb.js';
import { createInitialAdmin } from './services/auth.js';
import { seedTags, updateTags } from './db/seed.js';
import { seedAllJoyTags } from './services/joytagSeeder.js';
import { initializeAutoScanScheduler, shutdownAutoScanScheduler } from './services/autoScanScheduler.js';
import { initializeFileWatcher, shutdownFileWatcher, setScanSingleFileFn } from './services/fileWatcher.js';
import { scanSingleFile } from './services/scanner.js';
import { startPolling as startImapPolling, stopPolling as stopImapPolling, isImapConfigured } from './services/imapPoller.js';
import { startInvoiceGenerator, stopInvoiceGenerator } from './services/invoiceGenerator.js';
import { updateExpiredSubscriptions } from './services/subscriptionManager.js';
import { registerAllExecutors } from './services/stepExecutors/index.js';
import { seedPipelineTemplates } from './services/pipelineTemplates.js';
import { pipelineManager } from './services/pipelineManager.js';
import { initGeoIP, shutdownGeoIP } from './services/geoip.js';
import { loadGeoBlockingConfig } from './services/geoBlocking.js';

const fastify = Fastify({
  logger: true,
  // Increase max param length for long filenames (default is 100)
  maxParamLength: 500,
  // Trust X-Forwarded-For from reverse proxy for accurate client IPs
  trustProxy: true,
});

// Register plugins
// CORS configuration - restrict to allowed origins for security
// In production, ALLOWED_ORIGINS must be set in environment
const defaultOrigins = ['http://localhost:3080', 'http://localhost:8080'];
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : defaultOrigins;

// Warn if using defaults (likely forgot to set ALLOWED_ORIGINS in production)
if (!process.env.ALLOWED_ORIGINS) {
  console.warn('⚠️  ALLOWED_ORIGINS not set - using localhost defaults. Set this env var in production!');
}

await fastify.register(cors, {
  origin: (origin, cb) => {
    // Allow requests with no origin (like mobile apps, curl, etc.)
    if (!origin) {
      cb(null, true);
      return;
    }
    // SECURITY: Reject wildcard - it defeats CORS protection
    if (allowedOrigins.includes('*')) {
      console.error('SECURITY ERROR: ALLOWED_ORIGINS contains "*" which disables CORS protection');
      cb(new Error('Wildcard CORS is not permitted'), false);
      return;
    }
    // Check if origin is in allowed list
    if (allowedOrigins.includes(origin)) {
      cb(null, true);
    } else {
      cb(new Error('CORS not allowed'), false);
    }
  },
  credentials: true,
});

await fastify.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024 * 1024, // 10GB hard ceiling (actual limit enforced per-route via app setting)
  },
});

// Register WebSocket for WebRTC signaling
await fastify.register(websocket, {
  options: {
    maxPayload: 1024 * 1024, // 1MB max message size
    clientTracking: true,
  },
});

// Health check
fastify.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Register routes
fastify.register(videosRoutes, { prefix: '/api/videos' });
fastify.register(jobsRoutes, { prefix: '/api/jobs' });
fastify.register(compilationsRoutes, { prefix: '/api/compilations' });
fastify.register(scriptsRoutes, { prefix: '/api/scripts' });
fastify.register(publicRoutes, { prefix: '/api/public' });
fastify.register(authRoutes, { prefix: '/api/auth' });
fastify.register(adminRoutes, { prefix: '/api/admin' });
fastify.register(dashboardRoutes, { prefix: '/api/dashboard' });
fastify.register(playlistRoutes, { prefix: '/api/playlists' });
fastify.register(adsRoutes, { prefix: '/api' });
fastify.register(reactionsRoutes, { prefix: '/api/reactions' });
fastify.register(friendsRoutes, { prefix: '/api/friends' });
fastify.register(uploadsRoutes, { prefix: '/api/uploads' });
fastify.register(tagsRoutes, { prefix: '/api' });
fastify.register(digestsRoutes, { prefix: '/api' });
fastify.register(quickiesRoutes, { prefix: '/api/quickies' });
fastify.register(watchPartyRoutes, { prefix: '/api/watch-party' });
fastify.register(tagGenerationRoutes, { prefix: '/api' });
fastify.register(ollamaRoutes, { prefix: '/api/ollama' });
fastify.register(pipelineRoutes, { prefix: '/api/pipelines' });
fastify.register(paymentsRoutes, { prefix: '/api' });
fastify.register(facesRoutes, { prefix: '/api' });
fastify.register(notificationsRoutes, { prefix: '/api/notifications' });
fastify.register(uploadPortalRoutes, { prefix: '/api/upload-portal' });
fastify.register(porndbRoutes, { prefix: '/api/porndb' });

// Graceful shutdown handler
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  shutdownAutoScanScheduler();
  shutdownFileWatcher();
  stopImapPolling();
  stopInvoiceGenerator();
  shutdownGeoIP();
  fastify.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

// Global error handlers to prevent API crashes
// Prevent unhandled promise rejections from crashing the process
process.on('unhandledRejection', (reason, promise) => {
  fastify.log.error({ reason, promise }, 'Unhandled Promise Rejection');
  // Don't exit - log and continue
});

// Prevent uncaught exceptions from crashing the process
process.on('uncaughtException', (error) => {
  fastify.log.error({ error }, 'Uncaught Exception');
  // For database errors, log but continue; for other errors, exit gracefully
  if (error.message?.includes('SQLITE') || error.message?.includes('UNIQUE constraint')) {
    fastify.log.warn('Database error caught, continuing...');
  } else {
    // For critical errors, exit gracefully
    fastify.close(() => {
      process.exit(1);
    });
  }
});

// Start server
const start = async () => {
  try {
    // Seed default tags on first run, then update with any new tags
    await seedTags();
    await updateTags();

    // Seed all JoyTag/Danbooru tags (5,812 tags from top_tags.txt)
    // Skips existing tags, only adds new ones
    const joytagResult = await seedAllJoyTags({ skipExisting: true });
    if (joytagResult.errors.length > 0) {
      console.error('JoyTag seeding errors:', joytagResult.errors.join(', '));
    }
    if (joytagResult.newTagsAdded > 0) {
      console.log(`JoyTag seeding: added ${joytagResult.newTagsAdded} new tags`);
    } else if (joytagResult.errors.length === 0) {
      console.log('JoyTag seeding: no new tags to add');
    }

    // Create initial admin user from environment variables if none exists
    await createInitialAdmin();

    // Initialize pipeline system
    registerAllExecutors();
    await seedPipelineTemplates();
    await pipelineManager.syncFromDatabase();
    console.log('Pipeline system initialized');

    // Initialize GeoIP service (optional - requires MaxMind credentials)
    await initGeoIP();

    // Initialize geo-blocking configuration cache
    await loadGeoBlockingConfig();

    const port = parseInt(process.env.PORT || '3001');
    const host = process.env.HOST || '0.0.0.0';

    await fastify.listen({ port, host });
    console.log(`Server listening on http://${host}:${port}`);

    // Initialize auto-scan scheduler after routes are registered
    await initializeAutoScanScheduler();
    console.log('Auto-scan scheduler initialized');

    // Initialize inbox file watcher for real-time auto-digest
    setScanSingleFileFn(scanSingleFile);
    await initializeFileWatcher();
    console.log('Inbox file watcher initialized');

    // Initialize payment services
    if (isImapConfigured()) {
      startImapPolling();
      console.log('IMAP payment polling started');
    } else {
      console.log('IMAP not configured - payment polling disabled');
    }

    // Start invoice generator and run initial subscription check
    startInvoiceGenerator();
    await updateExpiredSubscriptions();
    console.log('Payment services initialized');
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
