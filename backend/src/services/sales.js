import { z } from 'zod';
import { db } from '../db/index.js';
import { requirePermission } from './common.js';
import { validation } from '../errors.js';
const querySchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50) });
export function listSales(actor, query = {}) {
  requirePermission(actor, 'sales:read', 'sales.list', 'sale', null, query);
  const parsed = querySchema.safeParse(query); if (!parsed.success) throw validation(parsed.error.issues[0]?.message);
  const { from, to, page, limit } = parsed.data;
  if (from && to && from > to) throw validation('from must be before or equal to to.');
  const where = []; const args = [];
  if (from) { where.push('s.sold_at >= ?'); args.push(`${from}T00:00:00.000Z`); }
  if (to) { where.push('s.sold_at < ?'); args.push(`${to}T23:59:59.999Z`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM sales s ${clause}`).get(...args).n;
  const data = db.prepare(`SELECT s.*,v.sku,v.size,v.color,p.title,p.handle FROM sales s JOIN variants v ON v.id=s.variant_id JOIN products p ON p.id=v.product_id ${clause} ORDER BY s.sold_at DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return { data, meta: { page, limit, total } };
}
