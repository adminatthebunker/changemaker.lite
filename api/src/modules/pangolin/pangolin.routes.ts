import { Router, type Request, type Response } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { pangolinClient } from '../../services/pangolin.client';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

const router = Router();

router.use(authenticate);
router.use(requireRole('SUPER_ADMIN'));

// Default resource definitions — all routed through nginx
const RESOURCE_DEFINITIONS = [
  { subdomain: 'app', name: 'Admin GUI' },
  { subdomain: 'api', name: 'API Server' },
  { subdomain: 'db', name: 'NocoDB' },
  { subdomain: 'docs', name: 'Documentation' },
  { subdomain: 'code', name: 'Code Server' },
  { subdomain: 'n8n', name: 'Workflows' },
  { subdomain: 'git', name: 'Gitea' },
  { subdomain: 'home', name: 'Homepage' },
  { subdomain: 'grafana', name: 'Grafana' },
  { subdomain: 'listmonk', name: 'Newsletter' },
  { subdomain: '', name: 'Public Site' }, // root domain
];

// GET /api/pangolin/status — Health + connection info
router.get('/status', async (_req: Request, res: Response) => {
  try {
    const configured = pangolinClient.configured;
    let healthy = false;

    if (configured) {
      healthy = await pangolinClient.healthCheck();
    }

    res.json({
      configured,
      healthy,
      pangolinUrl: env.PANGOLIN_API_URL || null,
      orgId: env.PANGOLIN_ORG_ID || null,
      siteId: env.PANGOLIN_SITE_ID || null,
      newtConfigured: !!(env.PANGOLIN_NEWT_ID && env.PANGOLIN_NEWT_SECRET),
    });
  } catch (err) {
    logger.error('Pangolin status check failed:', err);
    res.status(500).json({ error: { message: 'Failed to check Pangolin status', code: 'PANGOLIN_ERROR' } });
  }
});

// GET /api/pangolin/config — Current env config
router.get('/config', (_req: Request, res: Response) => {
  res.json({
    pangolinApiUrl: env.PANGOLIN_API_URL || null,
    pangolinEndpoint: env.PANGOLIN_ENDPOINT || null,
    orgId: env.PANGOLIN_ORG_ID || null,
    siteId: env.PANGOLIN_SITE_ID || null,
    newtId: env.PANGOLIN_NEWT_ID || null,
    newtConfigured: !!(env.PANGOLIN_NEWT_ID && env.PANGOLIN_NEWT_SECRET),
    domain: env.DOMAIN,
  });
});

// GET /api/pangolin/sites — List sites
router.get('/sites', async (_req: Request, res: Response) => {
  try {
    const sites = await pangolinClient.listSites();
    res.json({ sites });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: { message: msg, code: 'PANGOLIN_ERROR' } });
  }
});

// GET /api/pangolin/resources — List resources
router.get('/resources', async (_req: Request, res: Response) => {
  try {
    const resources = await pangolinClient.listResources();
    res.json({ resources });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: { message: msg, code: 'PANGOLIN_ERROR' } });
  }
});

// POST /api/pangolin/setup — Create site + all resources
router.post('/setup', async (req: Request, res: Response) => {
  try {
    if (!pangolinClient.configured) {
      res.status(400).json({
        error: { message: 'Pangolin not configured. Set PANGOLIN_API_URL, PANGOLIN_API_KEY, and PANGOLIN_ORG_ID in .env', code: 'NOT_CONFIGURED' },
      });
      return;
    }

    const domain = env.DOMAIN;
    const siteName = req.body?.siteName || `changemaker-${domain}`;

    // Create site (returns newt credentials)
    logger.info(`Creating Pangolin site: ${siteName}`);
    const site = await pangolinClient.createSite({ name: siteName, type: 'newt' });
    const siteId = site.siteId;

    logger.info(`Site created: ${siteId}`);

    // Create resources for all subdomains
    const created: Array<{ subdomain: string; name: string; resourceId: string }> = [];
    const errors: string[] = [];

    for (const def of RESOURCE_DEFINITIONS) {
      const fullDomain = def.subdomain ? `${def.subdomain}.${domain}` : domain;
      try {
        const resource = await pangolinClient.createResource({
          name: def.name,
          siteId,
          subdomain: def.subdomain || undefined,
          fullDomain,
          ssl: true,
          http: true,
          protocol: 'http',
          proxyPort: 80,
        });
        created.push({ subdomain: def.subdomain || '(root)', name: def.name, resourceId: resource.resourceId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`${fullDomain}: ${msg}`);
        logger.warn(`Failed to create resource for ${fullDomain}: ${msg}`);
      }
    }

    res.json({
      success: true,
      site: {
        siteId,
        name: siteName,
        newt: site.newt ? {
          newtId: site.newt.newtId,
          secret: site.newt.secret,
        } : null,
      },
      resources: { created: created.length, total: RESOURCE_DEFINITIONS.length, items: created, errors },
      instructions: site.newt ? [
        'Add these to your .env file:',
        `PANGOLIN_SITE_ID=${siteId}`,
        `PANGOLIN_NEWT_ID=${site.newt.newtId}`,
        `PANGOLIN_NEWT_SECRET=${site.newt.secret}`,
        `PANGOLIN_ENDPOINT=${env.PANGOLIN_ENDPOINT || 'https://pangolin.bnkserve.org'}`,
        'Then restart the newt container: docker compose up -d newt',
      ] : ['Site created but no Newt credentials returned. Check Pangolin dashboard.'],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Pangolin setup failed:', err);
    res.status(500).json({ error: { message: msg, code: 'PANGOLIN_ERROR' } });
  }
});

// POST /api/pangolin/sync — Sync resources (create missing, report status)
router.post('/sync', async (_req: Request, res: Response) => {
  try {
    if (!pangolinClient.configured) {
      res.status(400).json({ error: { message: 'Pangolin not configured', code: 'NOT_CONFIGURED' } });
      return;
    }

    const siteId = env.PANGOLIN_SITE_ID;
    if (!siteId) {
      res.status(400).json({ error: { message: 'PANGOLIN_SITE_ID not set. Run setup first.', code: 'NO_SITE' } });
      return;
    }

    const domain = env.DOMAIN;
    const existing = await pangolinClient.listResources();
    const existingDomains = new Set(existing.map(r => r.fullDomain || r.subdomain || ''));

    const created: string[] = [];
    const skipped: string[] = [];
    const errors: string[] = [];

    for (const def of RESOURCE_DEFINITIONS) {
      const fullDomain = def.subdomain ? `${def.subdomain}.${domain}` : domain;
      if (existingDomains.has(fullDomain)) {
        skipped.push(fullDomain);
        continue;
      }

      try {
        await pangolinClient.createResource({
          name: def.name,
          siteId,
          subdomain: def.subdomain || undefined,
          fullDomain,
          ssl: true,
          http: true,
          protocol: 'http',
          proxyPort: 80,
        });
        created.push(fullDomain);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`${fullDomain}: ${msg}`);
      }
    }

    res.json({
      success: true,
      created: created.length,
      skipped: skipped.length,
      errors: errors.length,
      details: { created, skipped, errors },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: { message: msg, code: 'PANGOLIN_ERROR' } });
  }
});

// DELETE /api/pangolin/resource/:id — Delete a resource
router.delete('/resource/:id', async (req: Request, res: Response) => {
  try {
    const resourceId = req.params.id as string;
    await pangolinClient.deleteResource(resourceId);
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: { message: msg, code: 'PANGOLIN_ERROR' } });
  }
});

export const pangolinRouter = router;
