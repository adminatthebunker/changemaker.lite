"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bulkGeocodeSchema = void 0;
const zod_1 = require("zod");
exports.bulkGeocodeSchema = zod_1.z.object({
    confidenceThreshold: zod_1.z.number().min(0).max(100).optional(),
    buildingType: zod_1.z.enum(['SINGLE_FAMILY', 'MULTI_UNIT', 'MIXED_USE', 'COMMERCIAL']).optional(),
    cutId: zod_1.z.string().cuid().optional(),
    limit: zod_1.z.number().min(1).max(5000).optional(),
});
//# sourceMappingURL=bulk-geocode.schemas.js.map