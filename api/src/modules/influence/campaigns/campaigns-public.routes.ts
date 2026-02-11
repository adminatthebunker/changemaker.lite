import { Router, Request, Response, NextFunction } from 'express';
import { campaignsService } from './campaigns.service';

const router = Router();

// GET /api/campaigns/public — list all active campaigns (public)
router.get(
  '/public',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const campaigns = await campaignsService.findActiveCampaigns();
      res.json(campaigns);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/campaigns/:slug/details — public campaign data (ACTIVE only)
router.get(
  '/:slug/details',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slug = req.params.slug as string;
      const campaign = await campaignsService.findBySlugPublic(slug);
      res.json(campaign);
    } catch (err) {
      next(err);
    }
  }
);

export { router as campaignPublicRouter };
