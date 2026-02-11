import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/error-handler';
import type { CreateCampaignInput, UpdateCampaignInput, ListCampaignsInput } from './campaigns.schemas';

const campaignSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  emailSubject: true,
  emailBody: true,
  callToAction: true,
  coverPhoto: true,
  status: true,
  allowSmtpEmail: true,
  allowMailtoLink: true,
  collectUserInfo: true,
  showEmailCount: true,
  showCallCount: true,
  allowEmailEditing: true,
  allowCustomRecipients: true,
  showResponseWall: true,
  highlightCampaign: true,
  targetGovernmentLevels: true,
  createdByUserId: true,
  createdByUserEmail: true,
  createdByUserName: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      emails: true,
      responses: true,
    },
  },
} satisfies Prisma.CampaignSelect;

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function resolveSlugCollision(slug: string, excludeId?: string): Promise<string> {
  let candidate = slug;
  let suffix = 2;

  while (true) {
    const existing = await prisma.campaign.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }

    candidate = `${slug}-${suffix}`;
    suffix++;
  }
}

interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

export const campaignsService = {
  async findAll(filters: ListCampaignsInput, user?: AuthUser) {
    const { page, limit, search, status } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.CampaignWhereInput = {};

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) where.status = status;

    // Non-admin users only see their own campaigns
    const adminRoles: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.INFLUENCE_ADMIN, UserRole.MAP_ADMIN];
    if (user && !adminRoles.includes(user.role)) {
      where.createdByUserId = user.id;
    }

    const [campaigns, total] = await Promise.all([
      prisma.campaign.findMany({
        where,
        select: campaignSelect,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.campaign.count({ where }),
    ]);

    return {
      campaigns,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async findById(id: string) {
    const campaign = await prisma.campaign.findUnique({
      where: { id },
      select: campaignSelect,
    });

    if (!campaign) {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    return campaign;
  },

  async findBySlug(slug: string) {
    const campaign = await prisma.campaign.findUnique({
      where: { slug },
      select: campaignSelect,
    });

    if (!campaign) {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    return campaign;
  },

  async create(data: CreateCampaignInput, user: AuthUser) {
    const baseSlug = generateSlug(data.title);
    const slug = await resolveSlugCollision(baseSlug);

    // Look up user name from DB
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { name: true },
    });

    // If highlighting this campaign, unset any other highlighted campaign
    if (data.highlightCampaign) {
      await prisma.campaign.updateMany({
        where: { highlightCampaign: true },
        data: { highlightCampaign: false },
      });
    }

    const campaign = await prisma.campaign.create({
      data: {
        ...data,
        slug,
        createdByUserId: user.id,
        createdByUserEmail: user.email,
        createdByUserName: dbUser?.name ?? null,
      },
      select: campaignSelect,
    });

    return campaign;
  },

  async update(id: string, data: UpdateCampaignInput) {
    const existing = await prisma.campaign.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    const updateData: Prisma.CampaignUpdateInput = { ...data };

    // Regenerate slug if title changes
    if (data.title && data.title !== existing.title) {
      const baseSlug = generateSlug(data.title);
      updateData.slug = await resolveSlugCollision(baseSlug, id);
    }

    // If highlighting this campaign, unset any other highlighted campaign
    if (data.highlightCampaign) {
      await prisma.campaign.updateMany({
        where: { highlightCampaign: true, id: { not: id } },
        data: { highlightCampaign: false },
      });
    }

    const campaign = await prisma.campaign.update({
      where: { id },
      data: updateData,
      select: campaignSelect,
    });

    return campaign;
  },

  async findActiveCampaigns() {
    return prisma.campaign.findMany({
      where: { status: 'ACTIVE' },
      select: campaignSelect,
      orderBy: [
        { highlightCampaign: 'desc' },
        { createdAt: 'desc' },
      ],
    });
  },

  async findBySlugPublic(slug: string) {
    const campaign = await prisma.campaign.findUnique({
      where: { slug },
      select: campaignSelect,
    });

    if (!campaign) {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    if (campaign.status !== 'ACTIVE') {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    return campaign;
  },

  async delete(id: string) {
    const existing = await prisma.campaign.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Campaign not found', 'CAMPAIGN_NOT_FOUND');
    }

    await prisma.campaign.delete({ where: { id } });
  },
};
