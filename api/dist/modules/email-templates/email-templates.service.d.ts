import { Prisma } from '@prisma/client';
import type { ListEmailTemplatesDto, CreateEmailTemplateDto, UpdateEmailTemplateDto, RollbackToVersionDto, ValidateTemplateDto, SendTestEmailDto } from './email-templates.schemas';
interface EmailTemplatesListResponse {
    templates: any[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}
interface ValidationResult {
    valid: boolean;
    errors: string[];
    warnings?: string[];
    extractedVariables?: string[];
}
export declare class EmailTemplatesService {
    /**
     * List email templates with pagination, search, and filters
     */
    list(params: ListEmailTemplatesDto): Promise<EmailTemplatesListResponse>;
    /**
     * Get a single email template by ID
     */
    getById(id: string): Promise<{
        _count: {
            versions: number;
            testLogs: number;
        };
        variables: {
            type: import(".prisma/client").$Enums.EmailTemplateVariableType;
            id: string;
            videoId: number | null;
            description: string | null;
            key: string;
            templateId: string;
            label: string;
            sortOrder: number;
            isRequired: boolean;
            isConditional: boolean;
            sampleValue: string | null;
        }[];
        updatedBy: {
            id: string;
            email: string;
            name: string | null;
        } | null;
        createdBy: {
            id: string;
            email: string;
            name: string | null;
        };
    } & {
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        category: import(".prisma/client").$Enums.EmailTemplateCategory;
        description: string | null;
        isActive: boolean;
        key: string;
        createdByUserId: string;
        updatedByUserId: string | null;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        isSystem: boolean;
    }>;
    /**
     * Get template by key
     */
    getByKey(key: string): Promise<({
        variables: {
            type: import(".prisma/client").$Enums.EmailTemplateVariableType;
            id: string;
            videoId: number | null;
            description: string | null;
            key: string;
            templateId: string;
            label: string;
            sortOrder: number;
            isRequired: boolean;
            isConditional: boolean;
            sampleValue: string | null;
        }[];
    } & {
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        category: import(".prisma/client").$Enums.EmailTemplateCategory;
        description: string | null;
        isActive: boolean;
        key: string;
        createdByUserId: string;
        updatedByUserId: string | null;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        isSystem: boolean;
    }) | null>;
    /**
     * Create a new email template
     */
    create(data: CreateEmailTemplateDto, userId: string): Promise<{
        variables: {
            type: import(".prisma/client").$Enums.EmailTemplateVariableType;
            id: string;
            videoId: number | null;
            description: string | null;
            key: string;
            templateId: string;
            label: string;
            sortOrder: number;
            isRequired: boolean;
            isConditional: boolean;
            sampleValue: string | null;
        }[];
    } & {
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        category: import(".prisma/client").$Enums.EmailTemplateCategory;
        description: string | null;
        isActive: boolean;
        key: string;
        createdByUserId: string;
        updatedByUserId: string | null;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        isSystem: boolean;
    }>;
    /**
     * Update an email template
     */
    update(id: string, data: UpdateEmailTemplateDto, userId: string): Promise<{
        variables: {
            type: import(".prisma/client").$Enums.EmailTemplateVariableType;
            id: string;
            videoId: number | null;
            description: string | null;
            key: string;
            templateId: string;
            label: string;
            sortOrder: number;
            isRequired: boolean;
            isConditional: boolean;
            sampleValue: string | null;
        }[];
    } & {
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        category: import(".prisma/client").$Enums.EmailTemplateCategory;
        description: string | null;
        isActive: boolean;
        key: string;
        createdByUserId: string;
        updatedByUserId: string | null;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        isSystem: boolean;
    }>;
    /**
     * Delete an email template
     */
    delete(id: string): Promise<void>;
    /**
     * Get version history for a template
     */
    getVersions(templateId: string): Promise<({
        createdBy: {
            id: string;
            email: string;
            name: string | null;
        };
    } & {
        id: string;
        createdAt: Date;
        createdByUserId: string;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        versionNumber: number;
        changeNotes: string | null;
        templateId: string;
    })[]>;
    /**
     * Get a specific version
     */
    getVersion(templateId: string, versionNumber: number): Promise<{
        createdBy: {
            id: string;
            email: string;
            name: string | null;
        };
    } & {
        id: string;
        createdAt: Date;
        createdByUserId: string;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        versionNumber: number;
        changeNotes: string | null;
        templateId: string;
    }>;
    /**
     * Rollback to a previous version
     */
    rollbackToVersion(templateId: string, data: RollbackToVersionDto, userId: string): Promise<{
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        category: import(".prisma/client").$Enums.EmailTemplateCategory;
        description: string | null;
        isActive: boolean;
        key: string;
        createdByUserId: string;
        updatedByUserId: string | null;
        subjectLine: string;
        htmlContent: string;
        textContent: string;
        isSystem: boolean;
    }>;
    /**
     * Validate template syntax
     */
    validateTemplate(data: ValidateTemplateDto): ValidationResult;
    /**
     * Send test email
     */
    sendTestEmail(templateId: string, data: SendTestEmailDto, userId: string): Promise<{
        success: boolean;
        messageId: string | undefined;
    }>;
    /**
     * Get test logs for a template
     */
    getTestLogs(templateId: string, limit?: number): Promise<({
        sentBy: {
            id: string;
            email: string;
            name: string | null;
        };
    } & {
        id: string;
        success: boolean;
        recipientEmail: string;
        sentAt: Date;
        templateId: string;
        testData: Prisma.JsonValue;
        errorMessage: string | null;
        messageId: string | null;
        sentByUserId: string;
    })[]>;
}
export declare const emailTemplatesService: EmailTemplatesService;
export {};
//# sourceMappingURL=email-templates.service.d.ts.map