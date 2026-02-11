import { Router, Request, Response, NextFunction } from 'express';
import { pagesService } from './pages.service';

const router = Router();

// GET /api/pages/:slug/view — get published page by slug (public)
router.get(
  '/:slug/view',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slug = req.params.slug as string;
      const page = await pagesService.findBySlugPublic(slug);
      res.json(page);
    } catch (err) {
      next(err);
    }
  }
);

export { router as pagesPublicRouter };
