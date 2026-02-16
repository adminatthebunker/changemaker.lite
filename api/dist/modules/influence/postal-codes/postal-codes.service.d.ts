import { Prisma } from '@prisma/client';
interface UpsertData {
    postalCode: string;
    city?: string | null;
    province?: string | null;
    centroidLat?: number | null;
    centroidLng?: number | null;
}
export declare const postalCodesService: {
    upsert(data: UpsertData): Promise<{
        id: string;
        city: string | null;
        postalCode: string;
        province: string | null;
        centroidLat: Prisma.Decimal | null;
        centroidLng: Prisma.Decimal | null;
        lastUpdated: Date;
    }>;
    findByPostalCode(code: string): Promise<{
        id: string;
        city: string | null;
        postalCode: string;
        province: string | null;
        centroidLat: Prisma.Decimal | null;
        centroidLng: Prisma.Decimal | null;
        lastUpdated: Date;
    } | null>;
    findAll(filters: {
        page: number;
        limit: number;
        search?: string;
    }): Promise<{
        postalCodes: {
            id: string;
            city: string | null;
            postalCode: string;
            province: string | null;
            centroidLat: Prisma.Decimal | null;
            centroidLng: Prisma.Decimal | null;
            lastUpdated: Date;
        }[];
        pagination: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    delete(code: string): Promise<{
        id: string;
        city: string | null;
        postalCode: string;
        province: string | null;
        centroidLat: Prisma.Decimal | null;
        centroidLng: Prisma.Decimal | null;
        lastUpdated: Date;
    }>;
};
export {};
//# sourceMappingURL=postal-codes.service.d.ts.map