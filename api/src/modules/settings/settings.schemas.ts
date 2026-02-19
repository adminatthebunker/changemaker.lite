import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a hex color (e.g. #ff00ff)');

export const updateSiteSettingsSchema = z.object({
  // Organization
  organizationName: z.string().min(1).max(100).optional(),
  organizationShortName: z.string().min(1).max(10).optional(),
  organizationLogoUrl: z.string().url().nullable().optional().or(z.literal('')),
  organizationFaviconUrl: z.string().url().nullable().optional().or(z.literal('')),

  // Admin theme
  adminColorPrimary: hexColor.optional(),
  adminColorBgBase: hexColor.optional(),

  // Public theme
  publicColorPrimary: hexColor.optional(),
  publicColorBgBase: hexColor.optional(),
  publicColorBgContainer: hexColor.optional(),
  publicHeaderGradient: z.string().max(500).optional(),

  // Text
  footerText: z.string().max(200).optional(),
  loginSubtitle: z.string().max(50).optional(),

  // Email branding
  emailFromName: z.string().min(1).max(100).optional(),

  // SMTP configuration
  smtpHost: z.string().max(255).optional(),
  smtpPort: z.number().int().min(0).max(65535).optional(),
  smtpUser: z.string().max(255).optional(),
  smtpPass: z.string().max(500).optional(),
  smtpFromAddress: z.string().max(255).optional(),
  smtpActiveProvider: z.enum(['mailhog', 'production']).optional(),
  emailTestMode: z.boolean().optional(),
  testEmailRecipient: z.string().max(255).optional(),

  // Registration settings
  enablePublicRegistration: z.boolean().optional(),
  enableEmailVerification: z.boolean().optional(),
  autoApproveVerifiedUsers: z.boolean().optional(),

  // Feature toggles
  enableInfluence: z.boolean().optional(),
  enableMap: z.boolean().optional(),
  enableNewsletter: z.boolean().optional(),
  enableLandingPages: z.boolean().optional(),
  enableMediaFeatures: z.boolean().optional(),
  enablePayments: z.boolean().optional(),
  enableGalleryAds: z.boolean().optional(),
  enableChat: z.boolean().optional(),
  enableEvents: z.boolean().optional(),

  // Notification settings
  notifyAdminShiftSignup: z.boolean().optional(),
  notifyAdminResponseSubmitted: z.boolean().optional(),
  notifyAdminSignRequested: z.boolean().optional(),
  notifyAdminShiftCancellation: z.boolean().optional(),
  notifyVolunteerSessionSummary: z.boolean().optional(),
  notifyVolunteerCancellation: z.boolean().optional(),
  notifyVolunteerShiftReminder: z.boolean().optional(),
});

export type UpdateSiteSettingsInput = z.infer<typeof updateSiteSettingsSchema>;
