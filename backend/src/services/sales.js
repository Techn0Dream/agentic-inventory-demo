import { z } from 'zod';
import { db } from '../db/index.js';
import { requirePermission } from './common.js';
import { validation } from '../errors.js';
const querySchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50) });
const summarySchema = z.object({
  from: z.iso.date().optional(), to: z.iso.date().optional(),
  group_by: z.enum(['category','product','month','day','channel','region','size']).default('month'),
  category: z.string().trim().max(255).optional()
});
const summaryDimensions = Object.freeze({
  category: 'p.category', product: 'p.title', month: "strftime('%Y-%m',s.sold_at)", day: 'date(s.sold_at)',
  channel: 's.channel', region: 's.region', size: 'v.size'
});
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

export function getSalesSummary(actor, query = {}) {
  requirePermission(actor, 'sales:read', 'sales.summary', 'sale', null, query);
  const parsed = summarySchema.safeParse(query);
  if (!parsed.success) throw validation(parsed.error.issues[0]?.message);
  const { from, to, group_by: groupBy, category } = parsed.data;
  if (from && to && from > to) throw validation('from must be before or equal to to.');
  const where = []; const args = [];
  if (from) { where.push('s.sold_at >= ?'); args.push(`${from}T00:00:00.000Z`); }
  if (to) { where.push('s.sold_at < ?'); args.push(`${to}T23:59:59.999Z`); }
  if (category) { where.push('p.category = ?'); args.push(category); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const dimension = summaryDimensions[groupBy];
  const data = db.prepare(`SELECT COALESCE(${dimension},'Uncategorized') AS label,
      COALESCE(SUM(s.quantity),0) AS units,
      COALESCE(SUM(s.quantity * s.unit_price),0) AS revenue,
      COUNT(DISTINCT s.id) AS orders
    FROM sales s JOIN variants v ON v.id=s.variant_id JOIN products p ON p.id=v.product_id
    ${clause} GROUP BY ${dimension} ORDER BY revenue DESC LIMIT 50`).all(...args);
  return { group_by: groupBy, data };
}
