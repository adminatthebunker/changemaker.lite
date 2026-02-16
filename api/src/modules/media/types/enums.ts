/**
 * User role enumeration
 * Must match Prisma UserRole enum
 */
export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  INFLUENCE_ADMIN = 'INFLUENCE_ADMIN',
  MAP_ADMIN = 'MAP_ADMIN',
  USER = 'USER',
  TEMP = 'TEMP',
}

/**
 * User account status enumeration
 * Must match Prisma UserStatus enum
 */
export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  BANNED = 'BANNED',
  PENDING = 'PENDING',
}
