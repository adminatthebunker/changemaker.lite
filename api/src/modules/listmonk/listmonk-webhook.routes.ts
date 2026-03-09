import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

const router = Router();

/**
 * POST /api/listmonk/webhook?secret=...
 *
 * Handles Listmonk webhook events for reverse sync (e.g., unsubscribes).
 * Validates a shared secret query parameter. No JWT auth — Listmonk calls this.
 */
router.post(
  '/webhook',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Accept secret from header (preferred) or query param (legacy fallback)
      const secret = (req.headers['x-webhook-secret'] as string) || (req.query.secret as string);
      if (!env.LISTMONK_WEBHOOK_SECRET || secret !== env.LISTMONK_WEBHOOK_SECRET) {
        res.status(403).json({ error: 'Invalid webhook secret' });
        return;
      }

      const event = req.body;
      const eventType = event?.event;

      if (eventType === 'subscriber.unsubscribed' || eventType === 'subscriber.disabled') {
        const email = event?.data?.subscriber?.email;
        if (!email) {
          res.json({ ok: true, action: 'skipped', reason: 'no email' });
          return;
        }

        // Store opt-out flag in user's permissions JSON field
        const user = await prisma.user.findUnique({
          where: { email },
          select: { id: true, permissions: true },
        });

        if (user) {
          const permissions = (user.permissions as Record<string, unknown>) || {};
          permissions.listmonkOptOut = true;
          permissions.listmonkOptOutAt = new Date().toISOString();

          await prisma.user.update({
            where: { id: user.id },
            data: { permissions: permissions as any },
          });

          logger.info(`Listmonk webhook: marked user ${email} as opted-out`);
          res.json({ ok: true, action: 'opted_out', email });
          return;
        }

        logger.debug(`Listmonk webhook: no user found for ${email}`);
        res.json({ ok: true, action: 'skipped', reason: 'user not found' });
        return;
      }

      // Unknown event type — acknowledge but don't process
      logger.debug(`Listmonk webhook: unhandled event type "${eventType}"`);
      res.json({ ok: true, action: 'ignored', eventType });
    } catch (err) {
      next(err);
    }
  },
);

export { router as listmonkWebhookRouter };
