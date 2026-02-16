/**
 * Payments API Routes
 *
 * Handles all payment, invoice, subscription, and plan management endpoints.
 */

import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, or, ilike, count, gte, lte, sql } from 'drizzle-orm';
import { adminMiddleware, authMiddleware } from '../middleware/auth.js';
import {
  getImapStatus,
  pollInbox,
  testConnection,
  isImapConfigured,
} from '../services/imapPoller.js';
import { matchPaymentToUsers, searchUsersForMatching } from '../services/userMatcher.js';
import {
  applyPaymentToInvoice,
  extendSubscription,
  grantLifetime,
  getSubscriptionStats,
  checkUserSubscriptionAccess,
  updateExpiredSubscriptions,
} from '../services/subscriptionManager.js';
import {
  createInvoice,
  cancelInvoice,
  updateInvoice,
  getInvoiceStats,
  generateRenewalInvoices,
} from '../services/invoiceGenerator.js';
import { parsePaymentEmail, validateParsedPayment, type EmailPayload } from '../services/paymentParser.js';

export default async function paymentsRoutes(fastify: FastifyInstance) {
  // ============================================
  // IMAP SERVICE ROUTES (Admin only)
  // ============================================

  // Get IMAP status
  fastify.get('/admin/payments/imap/status', { preHandler: adminMiddleware }, async () => {
    return getImapStatus();
  });

  // Trigger manual poll
  fastify.post('/admin/payments/imap/poll', { preHandler: adminMiddleware }, async () => {
    return await pollInbox();
  });

  // Test IMAP connection
  fastify.post('/admin/payments/imap/test', { preHandler: adminMiddleware }, async () => {
    return await testConnection();
  });

  // ============================================
  // PAYMENT ROUTES (Admin only)
  // ============================================

  // List payments with filters
  fastify.get('/admin/payments', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      status?: string;
      userId?: string;
      startDate?: string;
      endDate?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];

    if (query.status) {
      conditions.push(eq(schema.payments.status, query.status));
    }

    if (query.userId) {
      conditions.push(eq(schema.payments.userId, parseInt(query.userId)));
    }

    if (query.startDate) {
      conditions.push(gte(schema.payments.receivedAt, new Date(query.startDate)));
    }

    if (query.endDate) {
      conditions.push(lte(schema.payments.receivedAt, new Date(query.endDate)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [payments, [{ total }]] = await Promise.all([
      db.select({
        id: schema.payments.id,
        invoiceId: schema.payments.invoiceId,
        userId: schema.payments.userId,
        senderEmail: schema.payments.senderEmail,
        senderName: schema.payments.senderName,
        amountCAD: schema.payments.amountCAD,
        referenceNumber: schema.payments.referenceNumber,
        customMessage: schema.payments.customMessage,
        status: schema.payments.status,
        matchConfidence: schema.payments.matchConfidence,
        matchMethod: schema.payments.matchMethod,
        receivedAt: schema.payments.receivedAt,
        processedAt: schema.payments.processedAt,
        createdAt: schema.payments.createdAt,
      })
        .from(schema.payments)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(desc(schema.payments.receivedAt)),
      db.select({ total: count() })
        .from(schema.payments)
        .where(where),
    ]);

    // Get unmatched count for badge
    const [{ unmatchedCount }] = await db.select({ unmatchedCount: count() })
      .from(schema.payments)
      .where(eq(schema.payments.status, 'unmatched'));

    return {
      data: payments,
      total,
      limit,
      offset,
      unmatchedCount,
    };
  });

  // Get single payment with details
  fastify.get('/admin/payments/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, parseInt(id)),
    });

    if (!payment) {
      return reply.status(404).send({ error: 'Payment not found' });
    }

    // Get user details if matched
    let user = null;
    if (payment.userId) {
      user = await db.query.users.findFirst({
        where: eq(schema.users.id, payment.userId),
        columns: { id: true, username: true, email: true, subscriptionStatus: true },
      });
    }

    // Get potential matches for unmatched payments
    let potentialMatches = null;
    if (payment.status === 'unmatched') {
      const parsed = {
        senderEmail: payment.senderEmail,
        senderName: payment.senderName,
        amount: payment.amountCAD,
        referenceNumber: payment.referenceNumber,
        customMessage: payment.customMessage,
        confidence: payment.matchConfidence || 0,
        method: (payment.matchMethod || 'unknown') as 'regex' | 'llm' | 'hybrid',
      };
      const matchResult = await matchPaymentToUsers(parsed);
      potentialMatches = matchResult.matches;
    }

    return {
      ...payment,
      user,
      potentialMatches,
    };
  });

  // Match payment to user
  fastify.put('/admin/payments/:id/match', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { userId, invoiceId } = request.body as { userId: number; invoiceId?: number };
    const adminId = (request.user as { userId: number }).userId;

    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, parseInt(id)),
    });

    if (!payment) {
      return reply.status(404).send({ error: 'Payment not found' });
    }

    // Verify user exists
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return reply.status(400).send({ error: 'User not found' });
    }

    const now = new Date();

    // Update payment
    await db.update(schema.payments)
      .set({
        userId,
        status: 'matched',
        matchMethod: 'manual',
        matchConfidence: 1.0,
        processedAt: now,
        processedBy: adminId,
        updatedAt: now,
      })
      .where(eq(schema.payments.id, parseInt(id)));

    // Log audit
    await db.insert(schema.paymentAuditLog).values({
      paymentId: parseInt(id),
      userId,
      action: 'manual_match',
      previousState: { status: payment.status, userId: payment.userId },
      newState: { status: 'matched', userId },
      performedBy: adminId,
      createdAt: now,
    });

    // If invoice specified, apply payment
    if (invoiceId) {
      const result = await applyPaymentToInvoice(parseInt(id), invoiceId, adminId);
      if (!result.success) {
        return reply.status(400).send({ error: result.error });
      }
    }

    return { success: true };
  });

  // Apply payment to invoice
  fastify.put('/admin/payments/:id/apply', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { invoiceId } = request.body as { invoiceId: number };
    const adminId = (request.user as { userId: number }).userId;

    const result = await applyPaymentToInvoice(parseInt(id), invoiceId, adminId);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return { success: true };
  });

  // Mark payment as refunded
  fastify.put('/admin/payments/:id/refund', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { reason } = request.body as { reason?: string };
    const adminId = (request.user as { userId: number }).userId;

    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, parseInt(id)),
    });

    if (!payment) {
      return reply.status(404).send({ error: 'Payment not found' });
    }

    const now = new Date();

    await db.update(schema.payments)
      .set({
        status: 'refunded',
        updatedAt: now,
      })
      .where(eq(schema.payments.id, parseInt(id)));

    // Log audit
    await db.insert(schema.paymentAuditLog).values({
      paymentId: parseInt(id),
      userId: payment.userId,
      action: 'refunded',
      previousState: { status: payment.status },
      newState: { status: 'refunded' },
      performedBy: adminId,
      notes: reason,
      createdAt: now,
    });

    return { success: true };
  });

  // Reprocess payment parsing
  fastify.post('/admin/payments/:id/reprocess', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, parseInt(id)),
    });

    if (!payment) {
      return reply.status(404).send({ error: 'Payment not found' });
    }

    if (!payment.rawEmailJson) {
      return reply.status(400).send({ error: 'No raw email data available' });
    }

    // Re-parse the email
    const parsed = await parsePaymentEmail(payment.rawEmailJson as EmailPayload);

    if (!parsed) {
      return reply.status(400).send({ error: 'Could not parse email' });
    }

    // Re-run matching
    const matchResult = await matchPaymentToUsers(parsed);

    // Update payment with new parsing results
    await db.update(schema.payments)
      .set({
        senderEmail: parsed.senderEmail,
        senderName: parsed.senderName,
        amountCAD: parsed.amount,
        referenceNumber: parsed.referenceNumber,
        customMessage: parsed.customMessage,
        matchConfidence: matchResult.bestMatch?.confidence || null,
        matchMethod: matchResult.bestMatch?.matchMethod || null,
        updatedAt: new Date(),
      })
      .where(eq(schema.payments.id, parseInt(id)));

    return {
      success: true,
      parsed,
      matches: matchResult.matches,
      bestMatch: matchResult.bestMatch,
    };
  });

  // Search users for matching
  fastify.get('/admin/payments/users/search', { preHandler: adminMiddleware }, async (request) => {
    const { q } = request.query as { q: string };
    const users = await searchUsersForMatching(q);
    return { data: users };
  });

  // Get payment stats
  fastify.get('/admin/payments/stats', { preHandler: adminMiddleware }, async () => {
    const [subscriptionStats, invoiceStats] = await Promise.all([
      getSubscriptionStats(),
      getInvoiceStats(),
    ]);

    return {
      subscriptions: subscriptionStats,
      invoices: invoiceStats,
    };
  });

  // ============================================
  // INVOICE ROUTES (Admin only)
  // ============================================

  // List invoices
  fastify.get('/admin/invoices', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      status?: string;
      userId?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];

    if (query.status) {
      conditions.push(eq(schema.invoices.status, query.status));
    }

    if (query.userId) {
      conditions.push(eq(schema.invoices.userId, parseInt(query.userId)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [invoices, [{ total }]] = await Promise.all([
      db.select()
        .from(schema.invoices)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(desc(schema.invoices.createdAt)),
      db.select({ total: count() })
        .from(schema.invoices)
        .where(where),
    ]);

    return { data: invoices, total, limit, offset };
  });

  // Get single invoice
  fastify.get('/admin/invoices/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const invoice = await db.query.invoices.findFirst({
      where: eq(schema.invoices.id, parseInt(id)),
    });

    if (!invoice) {
      return reply.status(404).send({ error: 'Invoice not found' });
    }

    // Get user details
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, invoice.userId),
      columns: { id: true, username: true, email: true },
    });

    // Get plan details
    let plan = null;
    if (invoice.planId) {
      plan = await db.query.subscriptionPlans.findFirst({
        where: eq(schema.subscriptionPlans.id, invoice.planId),
      });
    }

    return { ...invoice, user, plan };
  });

  // Create invoice
  fastify.post('/admin/invoices', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      userId: number;
      planId?: number;
      amountCAD: number;
      dueDate: string;
      description?: string;
      notes?: string;
    };

    const result = await createInvoice({
      ...body,
      dueDate: new Date(body.dueDate),
    });

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return {
      success: true,
      invoiceId: result.invoiceId,
      invoiceNumber: result.invoiceNumber,
    };
  });

  // Update invoice
  fastify.put('/admin/invoices/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adminId = (request.user as { userId: number }).userId;
    const body = request.body as {
      amountCAD?: number;
      dueDate?: string;
      description?: string;
      notes?: string;
    };

    const result = await updateInvoice(
      parseInt(id),
      {
        ...body,
        dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
      },
      adminId
    );

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return { success: true };
  });

  // Cancel invoice
  fastify.delete('/admin/invoices/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const adminId = (request.user as { userId: number }).userId;
    const { reason } = request.query as { reason?: string };

    const result = await cancelInvoice(parseInt(id), adminId, reason);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return { success: true };
  });

  // Generate renewal invoices manually
  fastify.post('/admin/invoices/generate-renewals', { preHandler: adminMiddleware }, async () => {
    return await generateRenewalInvoices();
  });

  // ============================================
  // SUBSCRIPTION ROUTES (Admin only)
  // ============================================

  // List user subscriptions
  fastify.get('/admin/subscriptions', { preHandler: adminMiddleware }, async (request) => {
    const query = request.query as {
      status?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(parseInt(query.limit || '50'), 100);
    const offset = parseInt(query.offset || '0');

    const conditions = [];

    if (query.status) {
      conditions.push(eq(schema.users.subscriptionStatus, query.status));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [users, [{ total }]] = await Promise.all([
      db.select({
        id: schema.users.id,
        username: schema.users.username,
        email: schema.users.email,
        subscriptionStatus: schema.users.subscriptionStatus,
        subscriptionPlanId: schema.users.subscriptionPlanId,
        subscriptionEndDate: schema.users.subscriptionEndDate,
        lifetimeMember: schema.users.lifetimeMember,
        totalPaidCAD: schema.users.totalPaidCAD,
      })
        .from(schema.users)
        .where(where)
        .limit(limit)
        .offset(offset)
        .orderBy(desc(schema.users.subscriptionEndDate)),
      db.select({ total: count() })
        .from(schema.users)
        .where(where),
    ]);

    return { data: users, total, limit, offset };
  });

  // Get user subscription details
  fastify.get('/admin/subscriptions/:userId', { preHandler: adminMiddleware }, async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, parseInt(userId)),
      columns: {
        id: true,
        username: true,
        email: true,
        subscriptionStatus: true,
        subscriptionPlanId: true,
        subscriptionEndDate: true,
        lifetimeMember: true,
        totalPaidCAD: true,
      },
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Get subscription record
    const subscription = await db.query.userSubscriptions.findFirst({
      where: eq(schema.userSubscriptions.userId, parseInt(userId)),
    });

    // Get payment history
    const payments = await db.select()
      .from(schema.payments)
      .where(eq(schema.payments.userId, parseInt(userId)))
      .orderBy(desc(schema.payments.receivedAt))
      .limit(10);

    // Get invoice history
    const invoices = await db.select()
      .from(schema.invoices)
      .where(eq(schema.invoices.userId, parseInt(userId)))
      .orderBy(desc(schema.invoices.createdAt))
      .limit(10);

    return {
      user,
      subscription,
      payments,
      invoices,
    };
  });

  // Extend subscription
  fastify.post('/admin/subscriptions/:userId/extend', { preHandler: adminMiddleware }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const { days, notes } = request.body as { days: number; notes?: string };
    const adminId = (request.user as { userId: number }).userId;

    const result = await extendSubscription(parseInt(userId), days, adminId, notes);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return { success: true, newEndDate: result.newEndDate };
  });

  // Grant lifetime
  fastify.post('/admin/subscriptions/:userId/grant-lifetime', { preHandler: adminMiddleware }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const { notes } = request.body as { notes?: string };
    const adminId = (request.user as { userId: number }).userId;

    const result = await grantLifetime(parseInt(userId), adminId, notes);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    return { success: true };
  });

  // Update expired subscriptions (can be called manually or via cron)
  fastify.post('/admin/subscriptions/update-expired', { preHandler: adminMiddleware }, async () => {
    return await updateExpiredSubscriptions();
  });

  // ============================================
  // SUBSCRIPTION PLAN ROUTES (Admin only)
  // ============================================

  // List plans
  fastify.get('/admin/subscription-plans', { preHandler: adminMiddleware }, async () => {
    const plans = await db.select()
      .from(schema.subscriptionPlans)
      .orderBy(schema.subscriptionPlans.sortOrder);

    return { data: plans };
  });

  // Create plan
  fastify.post('/admin/subscription-plans', { preHandler: adminMiddleware }, async (request, reply) => {
    const body = request.body as {
      name: string;
      displayName: string;
      description?: string;
      priceCAD: number;
      durationDays?: number;
      sortOrder?: number;
    };

    try {
      const [plan] = await db.insert(schema.subscriptionPlans).values({
        ...body,
        isActive: true,
        createdAt: new Date(),
      }).returning();

      return { success: true, plan };
    } catch (error) {
      return reply.status(400).send({ error: 'Failed to create plan' });
    }
  });

  // Update plan
  fastify.put('/admin/subscription-plans/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as {
      displayName?: string;
      description?: string;
      priceCAD?: number;
      durationDays?: number;
      isActive?: boolean;
      sortOrder?: number;
    };

    try {
      await db.update(schema.subscriptionPlans)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(schema.subscriptionPlans.id, parseInt(id)));

      return { success: true };
    } catch (error) {
      return reply.status(400).send({ error: 'Failed to update plan' });
    }
  });

  // Delete plan (soft delete - set inactive)
  fastify.delete('/admin/subscription-plans/:id', { preHandler: adminMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      await db.update(schema.subscriptionPlans)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(schema.subscriptionPlans.id, parseInt(id)));

      return { success: true };
    } catch (error) {
      return reply.status(400).send({ error: 'Failed to delete plan' });
    }
  });

  // ============================================
  // USER ROUTES (Authenticated users)
  // ============================================

  // Get current user's subscription
  fastify.get('/user/subscription', { preHandler: authMiddleware }, async (request) => {
    const userId = (request.user as { userId: number }).userId;
    return await checkUserSubscriptionAccess(userId);
  });

  // Get current user's invoices
  fastify.get('/user/invoices', { preHandler: authMiddleware }, async (request) => {
    const userId = (request.user as { userId: number }).userId;

    const invoices = await db.select()
      .from(schema.invoices)
      .where(eq(schema.invoices.userId, userId))
      .orderBy(desc(schema.invoices.createdAt));

    return { data: invoices };
  });

  // Get current user's payment history
  fastify.get('/user/payments', { preHandler: authMiddleware }, async (request) => {
    const userId = (request.user as { userId: number }).userId;

    const payments = await db.select({
      id: schema.payments.id,
      amountCAD: schema.payments.amountCAD,
      receivedAt: schema.payments.receivedAt,
      status: schema.payments.status,
    })
      .from(schema.payments)
      .where(eq(schema.payments.userId, userId))
      .orderBy(desc(schema.payments.receivedAt));

    return { data: payments };
  });

  // Get available plans (for subscription page)
  fastify.get('/subscription-plans', async () => {
    const plans = await db.select()
      .from(schema.subscriptionPlans)
      .where(eq(schema.subscriptionPlans.isActive, true))
      .orderBy(schema.subscriptionPlans.sortOrder);

    return { data: plans };
  });
}
