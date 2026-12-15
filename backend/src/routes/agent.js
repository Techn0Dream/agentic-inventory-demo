import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { issueAgentToken, agentAuth } from '../auth/agent.js';
import { writeAudit } from '../audit.js';
import { listProducts, getProductBySku, createProduct } from '../services/products.js';
import { listInventory, updateStock } from '../services/inventory.js';
import { listSales, getSalesSummary } from '../services/sales.js';
import { buildDashboard } from '../services/dashboards.js';
import { HttpError } from '../errors.js';

const router = Router();
const tokenLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMITED', 'Agent token rate limit reached.')) });
const ok = (data, meta) => ({ data, ...(meta ? { meta } : {}), error: null });
function pageResult(result) { return ok(result.data, result.meta); }
function endpoint(action, handler) {
  return (req, res, next) => {
    try {
      const result = handler(req);
      const wrapped = result && result.data && result.meta ? pageResult(result) : ok(result);
      res.json(wrapped);
    } catch (error) { next(error); }
  };
}

router.post('/token', tokenLimiter, (req, res, next) => {
  try { res.json(ok(issueAgentToken(req.body))); }
  catch (error) { next(error); }
});

const api = Router();
api.use((req, res, next) => {
  res.on('finish', () => {
    const status = res.statusCode >= 400 ? (res.statusCode === 403 ? 'denied' : 'error') : 'ok';
    writeAudit(req.actor || { type: 'agent', id: 'anonymous' }, `agent.api.${req.method.toLowerCase()}`, 'request', req.path, { query: req.query }, status);
  });
  next();
});
router.post('/v1/token', tokenLimiter, (req, res, next) => {
  try { res.json(issueAgentToken(req.body)); }
  catch (error) { next(error); }
});
api.use(agentAuth);
api.get('/validate', endpoint('validate', (req) => ({ authenticated: true, client_id: req.actor.id, scopes: req.actor.scopes })));
api.get('/openapi.json', endpoint('openapi.read', () => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../openapi.json'), 'utf8'))));
api.get('/products', endpoint('products.list', (req) => listProducts(req.actor, req.query)));
api.get('/products/:sku', endpoint('products.get_by_sku', (req) => getProductBySku(req.actor, req.params.sku)));
api.post('/products', endpoint('products.create', (req) => createProduct(req.actor, req.body)));
api.get('/inventory', endpoint('inventory.list', (req) => listInventory(req.actor, req.query)));
api.patch('/inventory/:sku', endpoint('inventory.update', (req) => updateStock(req.actor, req.params.sku, req.body)));
api.get('/sales', endpoint('sales.list', (req) => listSales(req.actor, req.query)));
api.get('/sales/summary', endpoint('sales.summary', (req) => getSalesSummary(req.actor, req.query)));
api.post('/dashboard', endpoint('dashboard.build', (req) => buildDashboard(req.actor, req.body?.spec)));
api.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Agent API route not found.')));
api.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ data: null, error: { code: error.code || 'INTERNAL', message: status >= 500 ? 'An unexpected server error occurred.' : error.message } });
});
router.use('/v1', api);
router.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ data: null, error: { code: error.code || 'INTERNAL', message: status >= 500 ? 'An unexpected server error occurred.' : error.message } });
});
export default router;
