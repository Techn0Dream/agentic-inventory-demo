import { can } from '../auth/rbac.js';
import { writeAudit } from '../audit.js';
import { forbidden } from '../errors.js';

export function requirePermission(actor, permission, action, entity, entityId = null, payload = {}) {
  if (can(actor, permission)) return;
  writeAudit(actor, action, entity, entityId, payload, 'denied');
  throw forbidden();
}
export function auditDenied(actor, action, entity, entityId, payload = {}) {
  writeAudit(actor, action, entity, entityId, payload, 'denied');
}
