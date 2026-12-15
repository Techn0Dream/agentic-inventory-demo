export const ROLE_PERMISSIONS = {
  admin: [
    'products:read',
    'products:write',
    'products:delete',
    'inventory:read',
    'inventory:write',
    'sales:read',
    'import:run',
    'export:run',
    'dashboard:build',
    'users:manage',
    'audit:read',
  ],
  inventory_manager: [
    'products:read',
    'products:write',
    'inventory:read',
    'inventory:write',
    'sales:read',
    'import:run',
    'export:run',
    'dashboard:build',
  ],
  analyst: [
    'products:read',
    'inventory:read',
    'sales:read',
    'export:run',
    'dashboard:build',
  ],
};

export function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(user, permission) {
  if (!user) return false;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(permission);
  }
  return getPermissionsForRole(user.role).includes(permission);
}
