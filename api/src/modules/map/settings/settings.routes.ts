import { Router, Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { mapSettingsService } from './settings.service';
import { updateMapSettingsSchema } from './settings.schemas';
import { validate } from '../../../middleware/validate';
import { authenticate } from '../../../middleware/auth.middleware';
import { requireRole } from '../../../middleware/rbac.middleware';

const MAP_ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.MAP_ADMIN];

const router = Router();

// GET /api/map/settings — public (needed for map center/zoom)
router.get(
  '/',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await mapSettingsService.get();
      res.json(settings);
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/map/settings — admin only
router.put(
  '/',
  authenticate,
  requireRole(...MAP_ADMIN_ROLES),
  validate(updateMapSettingsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await mapSettingsService.update(req.body);
      res.json(settings);
    } catch (err) {
      next(err);
    }
  }
);

export { router as mapSettingsRouter };
