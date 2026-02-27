import { Router } from 'express';
import { authenticate } from '../../../middleware/auth.middleware';
import { requireRole } from '../../../middleware/rbac.middleware';
import { smsDeviceService } from './sms-device.service';

const router = Router();

router.use(authenticate, requireRole('SUPER_ADMIN', 'INFLUENCE_ADMIN'));

// GET /api/sms/device — latest device status
router.get('/', async (_req, res, next) => {
  try {
    const status = await smsDeviceService.getStatus();
    res.json(status);
  } catch (err) { next(err); }
});

// GET /api/sms/device/history — device status history
router.get('/history', async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const history = await smsDeviceService.getHistory(limit);
    res.json(history);
  } catch (err) { next(err); }
});

// GET /api/sms/device/live — live device info directly from Termux
router.get('/live', async (_req, res, next) => {
  try {
    const info = await smsDeviceService.getLiveInfo();
    res.json(info);
  } catch (err) { next(err); }
});

// POST /api/sms/device/sync — trigger immediate response sync
router.post('/sync', async (_req, res, next) => {
  try {
    const result = await smsDeviceService.triggerSync();
    res.json(result);
  } catch (err) { next(err); }
});

export const smsDeviceRouter = router;
