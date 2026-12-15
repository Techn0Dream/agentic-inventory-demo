import { z } from 'zod';
import { db } from '../db/index.js';
import { writeAudit } from '../audit.js';
import { validation } from '../errors.js';
import { requirePermission } from './common.js';

const dashboardSpecSchema = z.object({
  title: z.string().trim().min(1).max(120),
  chart_type: z.enum(['bar','line','pie','table']),
  metric: z.enum(['revenue','units','orders','stock']),
  group_by: z.enum(['category','product','month','day','channel','region','size']),
  filters: z.object({ category: z.string().trim().max(255).optional(), from: z.iso.date().optional(), to: z.iso.date().optional() }).strict().default({}),
  limit: z.number().int().min(1).max(50),
  sort: z.enum(['asc','desc'])
}).strict().superRefine((spec, context) => {
  if (spec.filters.from && spec.filters.to && spec.filters.from > spec.filters.to) {
    context.addIssue({ code: 'custom', path: ['filters','from'], message: 'from must be before or equal to to.' });
  }
  if (spec.metric === 'stock' && !['category','product','size'].includes(spec.group_by)) {
    context.addIssue({ code: 'custom', path: ['group_by'], message: 'Stock charts can group by category, product, or size.' });
  }
  if (spec.metric === 'stock' && (spec.filters.from || spec.filters.to)) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'Date filters apply to sales metrics, not stock.' });
  }
});

const groupBySql = Object.freeze({
  category: 'p.category', product: 'p.title', month: "strftime('%Y-%m',s.sold_at)", day: 'date(s.sold_at)',
  channel: 's.channel', region: 's.region', size: 'v.size'
});
const metricSql = Object.freeze({
  revenue: 'COALESCE(SUM(s.quantity * s.unit_price),0)',
  units: 'COALESCE(SUM(s.quantity),0)',
  orders: 'COUNT(DISTINCT s.id)',
  stock: 'COALESCE(SUM(v.stock),0)'
});

export function validateDashboardSpec(input) {
  const result = dashboardSpecSchema.safeParse(input);
  if (!result.success) throw validation(result.error.issues.map((issue) => issue.message).join('; '));
  return result.data;
}

export function buildDashboard(actor, input) {
  requirePermission(actor, 'dashboard:build', 'dashboard.build', 'dashboard', null, input);
  const spec = validateDashboardSpec(input);
  const dimension = groupBySql[spec.group_by];
  const metric = metricSql[spec.metric];
  const where = []; const args = [];
  if (spec.filters.category) { where.push('p.category = ?'); args.push(spec.filters.category); }
  if (spec.filters.from) { where.push('s.sold_at >= ?'); args.push(`${spec.filters.from}T00:00:00.000Z`); }
  if (spec.filters.to) { where.push('s.sold_at < ?'); args.push(`${spec.filters.to}T23:59:59.999Z`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const source = spec.metric === 'stock'
    ? `FROM variants v JOIN products p ON p.id=v.product_id`
    : `FROM sales s JOIN variants v ON v.id=s.variant_id JOIN products p ON p.id=v.product_id`;
  const rows = db.prepare(`SELECT COALESCE(${dimension},'Uncategorized') AS label, ${metric} AS value
    ${source} ${clause} GROUP BY ${dimension} ORDER BY value ${spec.sort.toUpperCase()} LIMIT ?`)
    .all(...args, spec.limit);
  const data = rows.map((row) => ({ label: String(row.label), value: Number(row.value) }));
  writeAudit(actor, 'dashboard.build', 'dashboard', null, { spec, rows: data.length });
  return { spec, data };
}
