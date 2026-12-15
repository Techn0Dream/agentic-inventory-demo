import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { login, humanAuth } from '../auth/human.js';
import * as products from '../services/products.js';
import * as inventory from '../services/inventory.js';
import * as sales from '../services/sales.js';
import * as importExport from '../services/importExport.js';
import { buildDashboard } from '../services/dashboards.js';
import { confirmPromptAction, runPrompt } from '../prompt/orchestrator.js';
import { listAudit, resetDemoData } from '../services/admin.js';
import { HttpError, notFound, validation } from '../errors.js';

const router = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMITED', 'Too many login attempts. Try again later.')) });
const promptLimit = Math.max(1, Number.parseInt(process.env.PROMPT_RATE_LIMIT_PER_HOUR || '20', 10) || 20);
const promptLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: promptLimit, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: (req) => String(req.actor?.id || 'anonymous'), handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMITED', 'Prompt limit reached. Try again in an hour.')) });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
function importUpload(kind) {
  return (req, _res, next) => {
    try { importExport.assertCanImport(req.actor, kind); }
    catch (error) { return next(error); }
    upload.single('file')(req, _res, (error) => {
      if (error) {
        importExport.recordImportFailure(req.actor, kind, { code: error.code || 'UPLOAD_ERROR' });
        return next(validation(error.code === 'LIMIT_FILE_SIZE' ? 'The uploaded file exceeds the 10 MB limit.' : 'Only one file can be uploaded in the file field.'));
      }
      next();
    });
  };
}
const idParam = (value) => { const result = z.coerce.number().int().positive().safeParse(value); if (!result.success) throw validation('id must be a positive integer.'); return result.data; };
router.post('/auth/login', loginLimiter, (req, res, next) => { try { res.json(login(req.body)); } catch (error) { next(error); } });
router.use(humanAuth);
router.get('/me', (req, res) => res.json({ user: req.user }));
router.get('/products', (req, res, next) => { try { res.json(products.listProducts(req.actor, req.query)); } catch (e) { next(e); } });
router.post('/products', (req, res, next) => { try { res.status(201).json(products.createProduct(req.actor, req.body)); } catch (e) { next(e); } });
router.get('/products/:id', (req, res, next) => { try { res.json(products.getProduct(req.actor, idParam(req.params.id))); } catch (e) { next(e); } });
router.patch('/products/:id', (req, res, next) => { try { res.json(products.updateProduct(req.actor, idParam(req.params.id), req.body)); } catch (e) { next(e); } });
router.delete('/products/:id', (req, res, next) => { try { res.json(products.deleteProduct(req.actor, idParam(req.params.id))); } catch (e) { next(e); } });
router.get('/inventory', (req, res, next) => { try { res.json(inventory.listInventory(req.actor, req.query)); } catch (e) { next(e); } });
router.patch('/inventory/:sku', (req, res, next) => { try { res.json(inventory.updateStock(req.actor, req.params.sku, req.body)); } catch (e) { next(e); } });
router.get('/sales', (req, res, next) => { try { res.json(sales.listSales(req.actor, req.query)); } catch (e) { next(e); } });
router.get('/dashboard', (req, res, next) => {
  try {
    const specText = z.string().min(1).max(20000).safeParse(req.query.spec);
    if (!specText.success) throw validation('spec must be a JSON dashboard specification.');
    let spec;
    try { spec = JSON.parse(specText.data); }
    catch { throw validation('spec must contain valid JSON.'); }
    res.json(buildDashboard(req.actor, spec));
  } catch (error) { next(error); }
});
router.post('/import/inventory', importUpload('inventory'), (req, res, next) => {
  try { res.json(importExport.importInventory(req.actor, req.file, { dryRun: req.query.dryRun ?? 'false' })); }
  catch (error) { next(error); }
});
router.post('/import/sales', importUpload('sales'), (req, res, next) => {
  try { res.json(importExport.importSales(req.actor, req.file, { dryRun: req.query.dryRun ?? 'false' })); }
  catch (error) { next(error); }
});
router.get('/export/inventory', (req, res, next) => {
  try {
    const file = importExport.exportInventory(req.actor, req.query);
    res.status(200).set('Content-Type', file.mimeType).set('Content-Disposition', `attachment; filename="${file.filename}"`).send(file.buffer);
  } catch (error) { next(error); }
});
router.get('/export/sales', (req, res, next) => {
  try {
    const file = importExport.exportSales(req.actor, req.query);
    res.status(200).set('Content-Type', file.mimeType).set('Content-Disposition', `attachment; filename="${file.filename}"`).send(file.buffer);
  } catch (error) { next(error); }
});
router.post('/prompt', promptLimiter, async (req, res, next) => {
  try { res.json(await runPrompt(req.actor, req.body)); }
  catch (error) { next(error); }
});
router.post('/prompt/confirm', async (req, res, next) => {
  try { res.json(await confirmPromptAction(req.actor, req.body)); }
  catch (error) { next(error); }
});
router.get('/audit', (req, res, next) => { try { res.json(listAudit(req.actor, req.query)); } catch (e) { next(e); } });
router.post('/admin/reset', async (req, res, next) => { try { res.json(await resetDemoData(req.actor)); } catch (e) { next(e); } });
router.all(['/prompt','/prompt/confirm','/dashboard'], (_req, _res, next) => next(notFound('Route not found.')));
export default router;
