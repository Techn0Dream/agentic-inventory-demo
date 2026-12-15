export const ROLE_PERMISSIONS = Object.freeze({
  admin: ['*'],
  inventory_manager: ['products:read','products:write','inventory:read','inventory:write','sales:read','import:run','export:run','dashboard:build'],
  analyst: ['products:read','inventory:read','sales:read','export:run','dashboard:build']
});

export function can(actor, permission) {
  if (!actor) return false;
  if (actor.permissions?.includes('*') || actor.permissions?.includes(permission)) return true;
  if (actor.type === 'user' || actor.type === 'prompt') return (ROLE_PERMISSIONS[actor.role] || []).some((entry) => entry === '*' || entry === permission);
  return actor.scopes?.includes(permission) === true;
}
