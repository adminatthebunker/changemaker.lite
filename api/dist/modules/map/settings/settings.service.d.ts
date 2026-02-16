import type { UpdateMapSettingsInput } from './settings.schemas';
export declare const mapSettingsService: {
    get(): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        latitude: import("@prisma/client/runtime/library").Decimal | null;
        longitude: import("@prisma/client/runtime/library").Decimal | null;
        createdBy: string | null;
        zoom: number | null;
        walkSheetTitle: string | null;
        walkSheetSubtitle: string | null;
        walkSheetFooter: string | null;
        qrCode1Url: string | null;
        qrCode1Label: string | null;
        qrCode2Url: string | null;
        qrCode2Label: string | null;
        qrCode3Url: string | null;
        qrCode3Label: string | null;
    }>;
    update(data: UpdateMapSettingsInput): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        latitude: import("@prisma/client/runtime/library").Decimal | null;
        longitude: import("@prisma/client/runtime/library").Decimal | null;
        createdBy: string | null;
        zoom: number | null;
        walkSheetTitle: string | null;
        walkSheetSubtitle: string | null;
        walkSheetFooter: string | null;
        qrCode1Url: string | null;
        qrCode1Label: string | null;
        qrCode2Url: string | null;
        qrCode2Label: string | null;
        qrCode3Url: string | null;
        qrCode3Label: string | null;
    }>;
};
//# sourceMappingURL=settings.service.d.ts.map