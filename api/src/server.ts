import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { env } from './config/env';
import { logger } from './utils/logger';
import { prisma } from './config/database';
import { redis } from './config/redis';
import { register, httpRequestDuration, httpRequestsTotal } from './utils/metrics';
import { errorHandler } from './middleware/error-handler';
import { globalRateLimit } from './middleware/rate-limit';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { campaignsRouter } from './modules/influence/campaigns/campaigns.routes';
import { campaignEmailsPublicRouter, campaignEmailsAdminRouter } from './modules/influence/campaign-emails/campaign-emails.routes';
import { emailQueueRouter } from './modules/influence/email-queue/email-queue.routes';
import { representativesRouter } from './modules/influence/representatives/representatives.routes';
import { campaignPublicRouter } from './modules/influence/campaigns/campaigns-public.routes';
import { responseCampaignPublicRouter, responsesPublicRouter, responsesAdminRouter } from './modules/influence/responses/responses.routes';
import { locationsAdminRouter, locationsPublicRouter } from './modules/map/locations/locations.routes';
import { cutsAdminRouter, cutsPublicRouter } from './modules/map/cuts/cuts.routes';
import { shiftsAdminRouter, shiftsPublicRouter, shiftsVolunteerRouter } from './modules/map/shifts/shifts.routes';
import { mapSettingsRouter } from './modules/map/settings/settings.routes';
import { qrRouter } from './modules/qr/qr.routes';
import { listmonkRouter } from './modules/listmonk/listmonk.routes';
import { pagesPublicRouter } from './modules/pages/pages-public.routes';
import { pagesAdminRouter } from './modules/pages/pages-admin.routes';
import { blocksRouter } from './modules/pages/blocks.routes';
import { docsRouter } from './modules/docs/docs.routes';
import { servicesRouter } from './modules/services/services.routes';
import { siteSettingsRouter } from './modules/settings/settings.routes';
import { canvassVolunteerRouter, canvassAdminRouter } from './modules/map/canvass/canvass.routes';
import { trackingVolunteerRouter, trackingAdminRouter } from './modules/map/tracking/tracking.routes';
import { geocodingRouter } from './modules/map/geocoding/geocoding.routes';
import { pangolinRouter } from './modules/pangolin/pangolin.routes';
import { narImportRouter } from './modules/map/locations/nar-import.routes';
import { initEncryption } from './utils/crypto';
import { emailService } from './services/email.service';
import { emailQueueService } from './services/email-queue.service';
import { startProxy, stopProxy } from './services/listmonk-proxy.service';
import { pagesService } from './modules/pages/pages.service';
import { canvassService } from './modules/map/canvass/canvass.service';
import { trackingService } from './modules/map/tracking/tracking.service';

const app = express();

// --- Middleware Stack ---
app.use(helmet({
  contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
}));

app.use(cors({
  origin: env.CORS_ORIGINS.split(',').map(s => s.trim()),
  credentials: true,
}));

app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(globalRateLimit);

// Request metrics
app.use((req, res, next) => {
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const route = req.route?.path || req.path;
    const labels = { method: req.method, route, status_code: res.statusCode.toString() };
    end(labels);
    httpRequestsTotal.inc(labels);
  });
  next();
});

// --- Health Check ---
app.get('/api/health', async (_req, res) => {
  const checks: Record<string, string> = {};

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'ok';
  } catch {
    checks.database = 'error';
  }

  try {
    await redis.ping();
    checks.redis = 'ok';
  } catch {
    checks.redis = 'error';
  }

  const healthy = Object.values(checks).every(v => v === 'ok');
  res.status(healthy ? 200 : 503).json({ status: healthy ? 'healthy' : 'degraded', checks });
});

// --- Metrics Endpoint ---
app.get('/api/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// --- API Routes ---
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/campaigns', campaignPublicRouter);          // Public campaign details (no auth)
app.use('/api/campaigns', responseCampaignPublicRouter);  // Public response routes (no auth)
app.use('/api/campaigns', campaignEmailsPublicRouter);    // Public email routes (no auth)
app.use('/api/campaigns', campaignEmailsAdminRouter);     // Admin email routes (auth required)
app.use('/api/campaigns', campaignsRouter);               // Admin campaign CRUD (auth required)
app.use('/api/responses', responsesPublicRouter);         // Public response actions (no auth)
app.use('/api/responses', responsesAdminRouter);          // Admin response moderation (auth required)
app.use('/api/email-queue', emailQueueRouter);
app.use('/api/representatives', representativesRouter);
app.use('/api/map/locations', locationsPublicRouter);    // Public map data (no auth)
app.use('/api/map/locations', locationsAdminRouter);     // Admin location CRUD (auth required)
app.use('/api/map/nar-import', narImportRouter);         // NAR server-side import (MAP_ADMIN+)
app.use('/api/map/cuts', cutsPublicRouter);              // Public cut polygons (no auth)
app.use('/api/map/cuts', cutsAdminRouter);               // Admin cut CRUD (auth required)
app.use('/api/map/shifts', shiftsPublicRouter);          // Public shift listing + signup (no auth)
app.use('/api/map/shifts', shiftsVolunteerRouter);       // Volunteer shift signup (auth required)
app.use('/api/map/shifts', shiftsAdminRouter);           // Admin shift CRUD (auth required)
app.use('/api/map/geocoding', geocodingRouter);          // Geocoding search (MAP_ADMIN+)
app.use('/api/map/settings', mapSettingsRouter);         // Map settings (public GET, auth PUT)
app.use('/api/qr', qrRouter);                           // QR code generation (public)
app.use('/api/listmonk', listmonkRouter);               // Listmonk newsletter sync (SUPER_ADMIN)
app.use('/api/pages', pagesPublicRouter);                // Public landing pages (no auth)
app.use('/api/pages', pagesAdminRouter);                 // Admin landing page CRUD (auth required)
app.use('/api/page-blocks', blocksRouter);               // Admin page block library (auth required)
app.use('/api/docs', docsRouter);                        // Docs status + config (auth required)
app.use('/api/services', servicesRouter);                // Platform services status (SUPER_ADMIN)
app.use('/api/map/canvass', canvassVolunteerRouter);       // Volunteer canvass routes (auth required)
app.use('/api/map/canvass', canvassAdminRouter);          // Admin canvass routes (MAP_ADMIN+)
app.use('/api/map/tracking', trackingVolunteerRouter);    // Volunteer GPS tracking (auth required)
app.use('/api/map/tracking', trackingAdminRouter);        // Admin GPS tracking (MAP_ADMIN+)
app.use('/api/settings', siteSettingsRouter);              // Site settings (public GET, SUPER_ADMIN PUT)
app.use('/api/pangolin', pangolinRouter);                  // Pangolin tunnel management (SUPER_ADMIN)

// --- Error Handler (must be last) ---
app.use(errorHandler);

// --- Start Server ---
async function start() {
  try {
    await prisma.$connect();
    logger.info('Database connected');

    // Initialize encryption for DB-stored secrets (SMTP password, etc.)
    initEncryption(env.ENCRYPTION_KEY || env.JWT_ACCESS_SECRET);

    // Rebuild SMTP transporter from DB settings (env fallback for empty fields)
    await emailService.rebuildTransporter();

    emailQueueService.startWorker();
    startProxy();

    // Close abandoned canvass sessions on startup + hourly
    canvassService.closeAbandonedSessions().catch(() => {});
    setInterval(() => {
      canvassService.closeAbandonedSessions().catch(() => {});
    }, 60 * 60 * 1000);

    // Clean old tracking data on startup + daily
    trackingService.cleanupOldData(30).catch(() => {});
    setInterval(() => trackingService.cleanupOldData(30).catch(() => {}), 24 * 60 * 60 * 1000);

    // Close stale tracking sessions (no data for 2h) — hourly
    trackingService.closeStaleTrackingSessions(120).catch(() => {});
    setInterval(() => trackingService.closeStaleTrackingSessions(120).catch(() => {}), 60 * 60 * 1000);

    // Sync MkDocs overrides on startup
    pagesService.syncOverrides()
      .then(({ imported, updated }) => {
        if (imported > 0 || updated > 0) {
          logger.info(`Startup sync: imported ${imported}, updated ${updated} MkDocs overrides`);
        }
      })
      .catch((err) => {
        logger.warn('Startup sync of MkDocs overrides failed:', err);
      });

    app.listen(env.PORT, () => {
      logger.info(`API server running on port ${env.PORT} [${env.NODE_ENV}]`);
    });
  } catch (err) {
    logger.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();

// Graceful shutdown
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    logger.info(`${signal} received, shutting down...`);
    await stopProxy();
    await emailQueueService.close();
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
}

export { app };
