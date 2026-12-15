import { z } from 'zod';
import { db } from '../db/index.js';
import { writeAudit } from '../audit.js';
import { notFound, validation } from '../errors.js';
import { requirePermission } from './common.js';

const querySchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50), q: z.string().trim().max(300).optional(), low_stock: z.enum(['true','false']).optional() });
const changeSchema = z.object({ stock: z.number().int().min(0).optional(), delta: z.number().int().optional() }).refine((v) => Number(v.stock !== undefined) + Number(v.delta !== undefined) === 1, 'Provide exactly one of stock or delta.');
const bulkChangeSchema = z.array(z.object({
  sku: z.string().trim().min(1).max(255),
  stock: z.number().int().min(0).optional(),
  delta: z.number().int().optional()
}).refine((v) => Number(v.stock !== undefined) + Number(v.delta !== undefined) === 1, 'Each update must provide exactly one of stock or delta.')).min(1).max(500);
function parse(schema, value) { const result = schema.safeParse(value); if (!result.success) throw validation(result.error.issues[0]?.message); return result.data; }
export function listInventory(actor, query = {}) {
  requirePermission(actor, 'inventory:read', 'inventory.list', 'inventory', null, query);
  const { page, limit, q, low_stock } = parse(querySchema, query);
  const where = []; const args = [];
  if (q) { where.push('(v.sku LIKE ? OR p.title LIKE ? OR v.size LIKE ? OR v.color LIKE ?)'); args.push(...Array(4).fill(`%${q}%`)); }
  if (low_stock === 'true') where.push('v.stock <= v.reorder_level');
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM variants v JOIN products p ON p.id=v.product_id ${clause}`).get(...args).n;
  const data = db.prepare(`SELECT v.*,p.title,p.handle,p.category FROM variants v JOIN products p ON p.id=v.product_id ${clause} ORDER BY p.title,v.sku LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return { data, meta: { page, limit, total } };
}
export function updateStock(actor, sku, input) {
  requirePermission(actor, 'inventory:write', 'inventory.update', 'variant', sku, input);
  const skuResult = z.string().trim().min(1).max(255).safeParse(sku);
  if (!skuResult.success) throw validation('sku is invalid.');
  sku = skuResult.data;
  const data = parse(changeSchema, input);
  const current = db.prepare('SELECT * FROM variants WHERE sku = ?').get(sku);
  if (!current) throw notFound('SKU not found.');
  const stock = data.stock ?? current.stock + data.delta;
  if (!Number.isSafeInteger(stock) || stock < 0) throw validation('Stock must be a nonnegative integer.');
  db.prepare('UPDATE variants SET stock = ? WHERE sku = ?').run(stock, sku);
  const updated = { ...current, stock };
  writeAudit(actor, 'inventory.update', 'variant', sku, { previous_stock: current.stock, stock });
  return updated;
}

export function validateBulkStockUpdate(actor, updates) {
  requirePermission(actor, 'inventory:write', 'inventory.bulk_update', 'inventory', null, { count: Array.isArray(updates) ? updates.length : null });
  return parse(bulkChangeSchema, updates);
}

export function bulkUpdateStock(actor, updates) {
  const rows = validateBulkStockUpdate(actor, updates);
  const applied = db.transaction(() => rows.map((row) => {
    const current = db.prepare('SELECT * FROM variants WHERE sku = ?').get(row.sku);
    if (!current) throw notFound(`SKU ${row.sku} not found.`);
    const stock = row.stock ?? current.stock + row.delta;
    if (!Number.isSafeInteger(stock) || stock < 0) throw validation(`Stock for ${row.sku} must be a nonnegative integer.`);
    db.prepare('UPDATE variants SET stock = ? WHERE sku = ?').run(stock, row.sku);
    writeAudit(actor, 'inventory.update', 'variant', row.sku, { previous_stock: current.stock, stock });
    return { sku: row.sku, previous_stock: current.stock, stock };
  }))();
  writeAudit(actor, 'inventory.bulk_update', 'inventory', null, { count: applied.length });
  return applied;
}
