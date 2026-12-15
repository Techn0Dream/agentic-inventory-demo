import { db } from './db/index.js';
export function writeAudit(actor, action, entity, entityId, payload = {}, status = 'ok') {
  db.prepare(`INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, payload, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(actor?.type || 'user', String(actor?.id ?? 'anonymous'), action, entity, entityId == null ? null : String(entityId), JSON.stringify(payload), status);
}
