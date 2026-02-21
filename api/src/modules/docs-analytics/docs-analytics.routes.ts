import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { validate } from '../../middleware/validate';
import { authenticate } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { docsAnalyticsRateLimit } from '../../middleware/rate-limit';
import { docsAnalyticsService } from './docs-analytics.service';
import { trackPageViewSchema, analyticsQuerySchema } from './docs-analytics.schemas';

const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.INFLUENCE_ADMIN, UserRole.MAP_ADMIN];

// --- Public Router (no auth) ---
export const docsAnalyticsPublicRouter = Router();

// Per-route CORS override: MkDocs runs on a different origin (root domain vs API subdomain)
import { env } from '../../config/env';
const DOCS_ORIGIN = env.ADMIN_URL || `https://docs.${env.DOMAIN}`;
docsAnalyticsPublicRouter.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', DOCS_ORIGIN);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Handle preflight
docsAnalyticsPublicRouter.options('/track', (_req, res) => {
  res.sendStatus(204);
});

// POST /api/docs-analytics/track — record page view (fire-and-forget)
docsAnalyticsPublicRouter.post(
  '/track',
  docsAnalyticsRateLimit,
  validate(trackPageViewSchema),
  async (req, res) => {
    const { path, referrer, sessionHash } = req.body;
    const userAgent = req.headers['user-agent'] || undefined;

    // Fire-and-forget: don't await, respond immediately
    docsAnalyticsService.recordPageView({ path, referrer, sessionHash, userAgent }).catch(() => {});

    res.sendStatus(204);
  },
);

// --- Admin Router (auth required) ---
export const docsAnalyticsAdminRouter = Router();
docsAnalyticsAdminRouter.use(authenticate);
docsAnalyticsAdminRouter.use(requireRole(...ADMIN_ROLES));

// GET /api/docs-analytics/summary?days=30
docsAnalyticsAdminRouter.get(
  '/summary',
  validate(analyticsQuerySchema, 'query'),
  async (req, res) => {
    const days = Number(req.query.days) || 30;
    const summary = await docsAnalyticsService.getSummary(days);
    res.json(summary);
  },
);

// POST /api/docs-analytics/cleanup — manual cleanup trigger
docsAnalyticsAdminRouter.post('/cleanup', async (_req, res) => {
  const deleted = await docsAnalyticsService.cleanupOldData(90);
  res.json({ deleted });
});
