import { prisma } from '../../../config/database';
import { Prisma } from '@prisma/client';
import { smsQueueService } from '../../../services/sms-queue.service';

export const smsConversationsService = {
  async findAll(options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    campaignId?: string;
    unreadOnly?: boolean;
  } = {}) {
    const { page = 1, limit = 50, search, status, campaignId, unreadOnly } = options;
    const skip = (page - 1) * limit;

    const where: Prisma.SmsConversationWhereInput = {};
    if (status) where.status = status as Prisma.EnumSmsConversationStatusFilter;
    if (campaignId) where.campaignId = campaignId;
    if (unreadOnly) where.unreadCount = { gt: 0 };
    if (search) {
      where.OR = [
        { phone: { contains: search } },
        { contactName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.smsConversation.findMany({
        where,
        orderBy: { lastMessageAt: 'desc' },
        skip,
        take: limit,
        include: {
          campaign: { select: { id: true, name: true } },
        },
      }),
      prisma.smsConversation.count({ where }),
    ]);

    return { items, total, page, limit };
  },

  async findById(id: string) {
    return prisma.smsConversation.findUnique({
      where: { id },
      include: {
        campaign: { select: { id: true, name: true } },
        contact: { select: { id: true, displayName: true } },
        messages: {
          orderBy: { sentAt: 'asc' },
          take: 200,
        },
      },
    });
  },

  async markRead(id: string) {
    // Mark conversation unread count to 0
    await prisma.smsConversation.update({
      where: { id },
      data: { unreadCount: 0 },
    });

    // Mark all unread messages in this conversation as read
    await prisma.smsMessage.updateMany({
      where: { conversationId: id, isRead: false },
      data: { isRead: true },
    });
  },

  async updateNotes(id: string, notes: string) {
    return prisma.smsConversation.update({
      where: { id },
      data: { notes },
    });
  },

  async updateTags(id: string, tags: string[]) {
    return prisma.smsConversation.update({
      where: { id },
      data: { tags: tags as unknown as Prisma.InputJsonValue },
    });
  },

  /**
   * Reply to a conversation (queues via BullMQ for rate limiting)
   */
  async reply(id: string, message: string) {
    const conversation = await prisma.smsConversation.findUnique({
      where: { id },
      select: { phone: true, campaignId: true, status: true },
    });
    if (!conversation) throw new Error('Conversation not found');
    if (conversation.status === 'OPTED_OUT') throw new Error('Cannot reply to opted-out conversation');

    // Create outbound message
    const smsMessage = await prisma.smsMessage.create({
      data: {
        phone: conversation.phone,
        message,
        direction: 'OUTBOUND',
        status: 'PENDING',
        connectionType: 'termux',
        campaignId: conversation.campaignId,
        conversationId: id,
      },
    });

    // Queue the SMS send
    await smsQueueService.addSmsJob({
      recipientId: smsMessage.id, // Use message ID as recipient ID for ad-hoc replies
      campaignId: conversation.campaignId || '',
      phone: conversation.phone,
      message,
      attemptNumber: 1,
    });

    // Update conversation stats
    await prisma.smsConversation.update({
      where: { id },
      data: {
        totalMessages: { increment: 1 },
        lastMessageAt: new Date(),
      },
    });

    return smsMessage;
  },

  async getStats() {
    const [total, active, optedOut, unread] = await Promise.all([
      prisma.smsConversation.count(),
      prisma.smsConversation.count({ where: { status: 'ACTIVE' } }),
      prisma.smsConversation.count({ where: { status: 'OPTED_OUT' } }),
      prisma.smsConversation.count({ where: { unreadCount: { gt: 0 } } }),
    ]);
    return { total, active, optedOut, unread };
  },

  /**
   * Bulk mark conversations as read
   */
  async bulkMarkRead(ids: string[]) {
    if (ids.length === 0) return { updated: 0 };

    const result = await prisma.smsConversation.updateMany({
      where: { id: { in: ids } },
      data: { unreadCount: 0 },
    });

    // Also mark all messages in these conversations as read
    await prisma.smsMessage.updateMany({
      where: { conversationId: { in: ids }, isRead: false },
      data: { isRead: true },
    });

    return { updated: result.count };
  },

  /**
   * Bulk close conversations
   */
  async bulkClose(ids: string[]) {
    if (ids.length === 0) return { updated: 0 };

    const result = await prisma.smsConversation.updateMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      data: { status: 'CLOSED' },
    });

    return { updated: result.count };
  },
};
