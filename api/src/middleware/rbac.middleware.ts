import { Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { AppError } from './error-handler';

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new AppError(401, 'Authentication required', 'AUTH_REQUIRED');
    }

    if (!roles.includes(req.user.role)) {
      throw new AppError(403, 'Insufficient permissions', 'FORBIDDEN');
    }

    next();
  };
}

export function requireNonTemp(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    throw new AppError(401, 'Authentication required', 'AUTH_REQUIRED');
  }

  if (req.user.role === UserRole.TEMP) {
    throw new AppError(403, 'Temporary accounts cannot access this resource', 'TEMP_FORBIDDEN');
  }

  next();
}
