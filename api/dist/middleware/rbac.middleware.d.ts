import { Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
export declare function requireRole(...roles: UserRole[]): (req: Request, _res: Response, next: NextFunction) => void;
export declare function requireNonTemp(req: Request, _res: Response, next: NextFunction): void;
//# sourceMappingURL=rbac.middleware.d.ts.map