import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { setServiceUp } from '../../utils/metrics';

const router = Router();
router.use(authenticate);
router.use(requireRole('SUPER_ADMIN'));

async function checkServiceHealth(url: string, timeoutMs = 3000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

// GET /api/services/status — check NocoDB, n8n, Gitea availability
router.get(
  '/status',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [nocodbOnline, n8nOnline, giteaOnline, mailhogOnline] = await Promise.all([
        checkServiceHealth(env.NOCODB_URL),
        checkServiceHealth(env.N8N_URL),
        checkServiceHealth(env.GITEA_URL),
        checkServiceHealth(env.MAILHOG_URL),
      ]);

      // Update Prometheus gauges
      setServiceUp('nocodb', nocodbOnline);
      setServiceUp('n8n', n8nOnline);
      setServiceUp('gitea', giteaOnline);
      setServiceUp('mailhog', mailhogOnline);

      res.json({
        nocodb: { online: nocodbOnline, url: env.NOCODB_URL },
        n8n: { online: n8nOnline, url: env.N8N_URL },
        gitea: { online: giteaOnline, url: env.GITEA_URL },
        mailhog: { online: mailhogOnline, url: env.MAILHOG_URL },
      });
    } catch (err) {
      logger.error('Failed to check services status', err);
      next(err);
    }
  },
);

// GET /api/services/config — return public-facing port numbers + subdomain info for iframe URLs
router.get(
  '/config',
  async (_req: Request, res: Response, _next: NextFunction) => {
    res.json({
      nocodbPort: env.NOCODB_EMBED_PORT,
      n8nPort: env.N8N_EMBED_PORT,
      giteaPort: env.GITEA_EMBED_PORT,
      mailhogPort: env.MAILHOG_EMBED_PORT,
      domain: env.DOMAIN,
      nocodbSubdomain: 'db',
      n8nSubdomain: 'n8n',
      giteaSubdomain: 'git',
      mailhogSubdomain: 'mail',
    });
  },
);

export const servicesRouter = router;
