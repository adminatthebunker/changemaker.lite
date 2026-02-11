import { z } from 'zod';
import { CampaignStatus, GovernmentLevel } from '@prisma/client';

export const createCampaignSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  emailSubject: z.string().min(1, 'Email subject is required'),
  emailBody: z.string().min(1, 'Email body is required'),
  callToAction: z.string().optional(),
  status: z.nativeEnum(CampaignStatus).optional().default(CampaignStatus.DRAFT),
  targetGovernmentLevels: z.array(z.nativeEnum(GovernmentLevel)).optional().default([]),
  allowSmtpEmail: z.boolean().optional().default(true),
  allowMailtoLink: z.boolean().optional().default(true),
  collectUserInfo: z.boolean().optional().default(true),
  showEmailCount: z.boolean().optional().default(true),
  showCallCount: z.boolean().optional().default(true),
  allowEmailEditing: z.boolean().optional().default(false),
  allowCustomRecipients: z.boolean().optional().default(false),
  showResponseWall: z.boolean().optional().default(false),
  highlightCampaign: z.boolean().optional().default(false),
  coverPhoto: z.string().optional(),
});

export const updateCampaignSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  emailSubject: z.string().min(1).optional(),
  emailBody: z.string().min(1).optional(),
  callToAction: z.string().nullable().optional(),
  status: z.nativeEnum(CampaignStatus).optional(),
  targetGovernmentLevels: z.array(z.nativeEnum(GovernmentLevel)).optional(),
  allowSmtpEmail: z.boolean().optional(),
  allowMailtoLink: z.boolean().optional(),
  collectUserInfo: z.boolean().optional(),
  showEmailCount: z.boolean().optional(),
  showCallCount: z.boolean().optional(),
  allowEmailEditing: z.boolean().optional(),
  allowCustomRecipients: z.boolean().optional(),
  showResponseWall: z.boolean().optional(),
  highlightCampaign: z.boolean().optional(),
  coverPhoto: z.string().nullable().optional(),
});

export const listCampaignsSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  status: z.nativeEnum(CampaignStatus).optional(),
});

export const campaignIdSchema = z.object({
  id: z.string().min(1),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
export type ListCampaignsInput = z.infer<typeof listCampaignsSchema>;
