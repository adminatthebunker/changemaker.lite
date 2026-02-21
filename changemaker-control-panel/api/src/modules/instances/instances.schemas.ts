import { z } from 'zod';

export const createInstanceSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  domain: z.string().min(3).max(255),
  adminEmail: z.string().email(),
  enableMedia: z.boolean().default(false),
  enableChat: z.boolean().default(false),
  enableGancio: z.boolean().default(false),
  enableListmonk: z.boolean().default(false),
  enableMonitoring: z.boolean().default(false),
  enableDevTools: z.boolean().default(false),
  enablePayments: z.boolean().default(false),
  smtpHost: z.string().optional(),
  smtpPort: z.coerce.number().optional(),
  smtpUser: z.string().optional(),
  smtpFrom: z.string().optional(),
  emailTestMode: z.boolean().default(true),
  enablePangolin: z.boolean().default(false),
  notes: z.string().optional(),
});

export const updateInstanceSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  enableMedia: z.boolean().optional(),
  enableChat: z.boolean().optional(),
  enableGancio: z.boolean().optional(),
  enableListmonk: z.boolean().optional(),
  enableMonitoring: z.boolean().optional(),
  enableDevTools: z.boolean().optional(),
  enablePayments: z.boolean().optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.coerce.number().optional(),
  smtpUser: z.string().optional(),
  smtpFrom: z.string().optional(),
  emailTestMode: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});

export const registerInstanceSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  domain: z.string().min(3).max(255),
  basePath: z.string().min(1),
  composeProject: z.string().min(1),
  portConfig: z.object({
    api: z.coerce.number().int().min(1).max(65535),
    admin: z.coerce.number().int().min(1).max(65535),
    postgres: z.coerce.number().int().min(1).max(65535),
    nginx: z.coerce.number().int().min(1).max(65535),
  }),
  adminEmail: z.string().email().optional().default('admin@localhost'),
  enableMedia: z.boolean().default(false),
  enableChat: z.boolean().default(false),
  enableGancio: z.boolean().default(false),
  enableListmonk: z.boolean().default(false),
  enableMonitoring: z.boolean().default(false),
  enableDevTools: z.boolean().default(false),
  enablePayments: z.boolean().default(false),
  notes: z.string().optional(),
});

export const reconfigureInstanceSchema = z.object({
  enableMedia: z.boolean().optional(),
  enableChat: z.boolean().optional(),
  enableGancio: z.boolean().optional(),
  enableListmonk: z.boolean().optional(),
  enableMonitoring: z.boolean().optional(),
  enableDevTools: z.boolean().optional(),
  enablePayments: z.boolean().optional(),
});

export const importInstancesSchema = z.object({
  instances: z.array(registerInstanceSchema).min(1).max(50),
});

export type CreateInstanceInput = z.infer<typeof createInstanceSchema>;
export type UpdateInstanceInput = z.infer<typeof updateInstanceSchema>;
export type RegisterInstanceInput = z.infer<typeof registerInstanceSchema>;
export type ReconfigureInstanceInput = z.infer<typeof reconfigureInstanceSchema>;
export type ImportInstancesInput = z.infer<typeof importInstancesSchema>;
