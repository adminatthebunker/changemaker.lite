import { Router, Request, Response, NextFunction } from 'express';
import { homepageService } from './homepage.service';

const router = Router();

// GET /api/homepage — Aggregated public homepage data (no auth)
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await homepageService.getPublicData();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export { router as homepageRouter };
