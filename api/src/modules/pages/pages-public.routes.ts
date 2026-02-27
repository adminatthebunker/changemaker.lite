import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database';
import { pagesService } from './pages.service';

const router = Router();

// GET /api/pages/listed — get published + listed pages for public index (no auth)
router.get(
  '/listed',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const pages = await prisma.landingPage.findMany({
        where: { published: true, listed: true },
        select: {
          slug: true,
          title: true,
          description: true,
          seoImage: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
      });
      res.json(pages);
    } catch (err) {
      next(err);
    }
  }
);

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
