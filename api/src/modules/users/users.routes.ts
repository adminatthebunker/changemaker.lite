import { Router, Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { usersService } from './users.service';
import { createUserSchema, updateUserSchema, listUsersSchema } from './users.schemas';
import { validate } from '../../middleware/validate';
import { authenticate } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/rbac.middleware';

const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.INFLUENCE_ADMIN, UserRole.MAP_ADMIN];

const router = Router();

// All user routes require authentication
router.use(authenticate);

// GET /api/users — list users (admin only)
router.get(
  '/',
  requireRole(...ADMIN_ROLES),
  validate(listUsersSchema, 'query'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await usersService.findAll(req.query as any);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/users/:id — get user (admin or self)
router.get(
  '/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const isAdmin = ADMIN_ROLES.includes(req.user!.role);
      const isSelf = req.user!.id === id;

      if (!isAdmin && !isSelf) {
        res.status(403).json({ error: { message: 'Insufficient permissions', code: 'FORBIDDEN' } });
        return;
      }

      const user = await usersService.findById(id);
      res.json(user);
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/users — create user (admin only)
router.post(
  '/',
  requireRole(...ADMIN_ROLES),
  validate(createUserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await usersService.create(req.body);
      res.status(201).json(user);
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/users/:id — update user (admin or self, role changes admin-only)
router.put(
  '/:id',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const isAdmin = ADMIN_ROLES.includes(req.user!.role);
      const isSelf = req.user!.id === id;

      if (!isAdmin && !isSelf) {
        res.status(403).json({ error: { message: 'Insufficient permissions', code: 'FORBIDDEN' } });
        return;
      }

      // Non-admins cannot change role or status
      if (!isAdmin) {
        delete req.body.role;
        delete req.body.status;
      }

      const parsed = updateUserSchema.parse(req.body);
      const user = await usersService.update(id, parsed);
      res.json(user);
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/users/:id — delete user (admin only)
router.delete(
  '/:id',
  requireRole(...ADMIN_ROLES),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      await usersService.delete(id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

export { router as usersRouter };
