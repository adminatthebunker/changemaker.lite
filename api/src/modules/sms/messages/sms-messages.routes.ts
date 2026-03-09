import { Router } from 'express';
import { authenticate } from '../../../middleware/auth.middleware';
import { requireRole } from '../../../middleware/rbac.middleware';
import { smsMessagesService } from './sms-messages.service';
import { BROADCAST_ROLES } from '../../../utils/roles';

const router = Router();

router.use(authenticate, requireRole(...BROADCAST_ROLES));

// GET /api/sms/messages — list all messages
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const result = await smsMessagesService.findAll({
      page,
      limit,
      direction: req.query.direction as string | undefined,
      phone: req.query.phone as string | undefined,
    });
    res.json(result);
  } catch (err) { next(err); }
});

// GET /api/sms/messages/followups — messages needing follow-up
router.get('/followups', async (_req, res, next) => {
  try {
    const messages = await smsMessagesService.getFollowups();
    res.json(messages);
  } catch (err) { next(err); }
});

// POST /api/sms/messages/send — send ad-hoc SMS
router.post('/send', async (req, res, next) => {
  try {
    const { phone, message } = req.body as { phone?: string; message?: string };
    if (!phone || !message) {
      res.status(400).json({ error: 'Phone and message are required' });
      return;
    }
    const result = await smsMessagesService.sendSingle(phone, message);
    res.json(result);
  } catch (err) { next(err); }
});

export const smsMessagesRouter = router;
