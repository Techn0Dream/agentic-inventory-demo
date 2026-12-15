import { db } from '../db/index.js';
import { z } from 'zod';
import { writeAudit } from '../audit.js';
import { requirePermission } from './common.js';
import { validation } from '../errors.js';
export function listAudit(actor, query = {}) {
  requirePermission(actor, 'audit:read', 'audit.list', 'audit_log', null, query);
  const parsed = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50) }).safeParse(query);
  if (!parsed.success) throw validation(parsed.error.issues[0]?.message);
  const { page, limit } = parsed.data;
  const total = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get().n;
  return { data: db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, (page - 1) * limit).map((row) => ({ ...row, payload: JSON.parse(row.payload) })), meta: { page, limit, total } };
}
export async function resetDemoData(actor) {
  requirePermission(actor, 'users:manage', 'admin.reset', 'database');
  const result = await (await import('../db/seed.js')).seedData({ reset: true });
  writeAudit(actor, 'admin.reset', 'database', null, result);
  return result;
}
