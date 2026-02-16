"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UserStatus = exports.UserRole = void 0;
/**
 * User role enumeration
 * Must match Prisma UserRole enum
 */
var UserRole;
(function (UserRole) {
    UserRole["SUPER_ADMIN"] = "SUPER_ADMIN";
    UserRole["INFLUENCE_ADMIN"] = "INFLUENCE_ADMIN";
    UserRole["MAP_ADMIN"] = "MAP_ADMIN";
    UserRole["USER"] = "USER";
    UserRole["TEMP"] = "TEMP";
})(UserRole || (exports.UserRole = UserRole = {}));
/**
 * User account status enumeration
 * Must match Prisma UserStatus enum
 */
var UserStatus;
(function (UserStatus) {
    UserStatus["ACTIVE"] = "ACTIVE";
    UserStatus["INACTIVE"] = "INACTIVE";
    UserStatus["BANNED"] = "BANNED";
    UserStatus["PENDING"] = "PENDING";
})(UserStatus || (exports.UserStatus = UserStatus = {}));
//# sourceMappingURL=enums.js.map