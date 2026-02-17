import { UserRole } from '@prisma/client';

const ROLE_PRIORITY: Record<string, number> = {
  SUPER_ADMIN: 5,
  INFLUENCE_ADMIN: 4,
  MAP_ADMIN: 3,
  USER: 2,
  TEMP: 1,
};

export const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.INFLUENCE_ADMIN, UserRole.MAP_ADMIN];

/** Check if the user has any of the specified roles */
export function hasAnyRole(user: { roles?: unknown; role?: UserRole }, roles: UserRole[]): boolean {
  const userRoles = getUserRoles(user);
  return userRoles.some(r => roles.includes(r));
}

/** Check if user has any admin role */
export function isAdmin(user: { roles?: unknown; role?: UserRole }): boolean {
  return hasAnyRole(user, ADMIN_ROLES);
}

/** Get the primary (highest-priority) role from a roles array */
export function getPrimaryRole(roles: UserRole[]): UserRole {
  if (roles.length === 0) return UserRole.USER;
  return roles.reduce((highest, current) =>
    (ROLE_PRIORITY[current] || 0) > (ROLE_PRIORITY[highest] || 0) ? current : highest
  );
}

/** Safely extract UserRole[] from a user object (handles old single-role and new multi-role) */
export function getUserRoles(user: { roles?: unknown; role?: UserRole }): UserRole[] {
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles as UserRole[];
  }
  if (user.role) return [user.role];
  return [UserRole.USER];
}
