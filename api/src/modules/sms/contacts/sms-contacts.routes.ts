import { Router } from 'express';
import { authenticate } from '../../../middleware/auth.middleware';
import { requireRole } from '../../../middleware/rbac.middleware';
import { validate } from '../../../middleware/validate';
import { smsContactsService } from './sms-contacts.service';
import { createContactListSchema, updateContactListSchema, createContactEntrySchema } from './sms-contacts.schemas';

const router = Router();

// All routes require authentication + SUPER_ADMIN or INFLUENCE_ADMIN
router.use(authenticate, requireRole('SUPER_ADMIN', 'INFLUENCE_ADMIN'));

// --- Contact Lists ---

// GET /api/sms/contacts — list all contact lists
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const result = await smsContactsService.findAll(page, limit);
    res.json(result);
  } catch (err) { next(err); }
});

// POST /api/sms/contacts — create a new contact list
router.post('/', validate(createContactListSchema), async (req, res, next) => {
  try {
    const list = await smsContactsService.createList(req.body, req.user!.id);
    res.status(201).json(list);
  } catch (err) { next(err); }
});

// GET /api/sms/contacts/:id — get a single contact list
router.get('/:id', async (req, res, next) => {
  try {
    const list = await smsContactsService.findById(req.params.id as string);
    if (!list) { res.status(404).json({ error: 'Contact list not found' }); return; }
    res.json(list);
  } catch (err) { next(err); }
});

// PUT /api/sms/contacts/:id — update a contact list
router.put('/:id', validate(updateContactListSchema), async (req, res, next) => {
  try {
    const list = await smsContactsService.updateList(req.params.id as string, req.body);
    res.json(list);
  } catch (err) { next(err); }
});

// DELETE /api/sms/contacts/:id — archive a contact list
router.delete('/:id', async (req, res, next) => {
  try {
    await smsContactsService.archiveList(req.params.id as string);
    res.json({ success: true });
  } catch (err) { next(err); }
});

// --- Entries ---

// GET /api/sms/contacts/:id/entries — list entries in a contact list
router.get('/:id/entries', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const result = await smsContactsService.getEntries(req.params.id as string, page, limit);
    res.json(result);
  } catch (err) { next(err); }
});

// POST /api/sms/contacts/:id/entries — add a single entry
router.post('/:id/entries', validate(createContactEntrySchema), async (req, res, next) => {
  try {
    const entry = await smsContactsService.addEntry(req.params.id as string, req.body);
    res.status(201).json(entry);
  } catch (err) { next(err); }
});

// DELETE /api/sms/contacts/:id/entries/:entryId — remove an entry
router.delete('/:id/entries/:entryId', async (req, res, next) => {
  try {
    await smsContactsService.deleteEntry(req.params.entryId as string);
    res.json({ success: true });
  } catch (err) { next(err); }
});

// --- Import ---

// POST /api/sms/contacts/:id/import-csv — import contacts from CSV text
router.post('/:id/import-csv', async (req, res, next) => {
  try {
    const { csv, filename } = req.body as { csv?: string; filename?: string };
    if (!csv || typeof csv !== 'string') {
      res.status(400).json({ error: 'CSV text is required in the "csv" field' });
      return;
    }
    const result = await smsContactsService.importCsv(req.params.id as string, csv, filename);
    res.json(result);
  } catch (err) { next(err); }
});

// POST /api/sms/contacts/:id/import-phone — import contacts from phone address book
router.post('/:id/import-phone', async (req, res, next) => {
  try {
    const result = await smsContactsService.importFromPhone(req.params.id as string);
    res.json(result);
  } catch (err) { next(err); }
});

export const smsContactsRouter = router;
