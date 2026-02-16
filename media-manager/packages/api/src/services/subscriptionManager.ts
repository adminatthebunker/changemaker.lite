/**
 * Subscription Manager Service
 *
 * Handles subscription lifecycle: status updates, applying payments,
 * extending subscriptions, and grace period management.
 */

import { db, schema } from '../db/index.js';
import { eq, and, lt, lte, isNull, desc, sql } from 'drizzle-orm';
import type { SubscriptionStatus, InvoiceStatus } from '../db/schema.js';

// Configuration (can be stored in appSettings later)
const GRACE_PERIOD_DAYS = 7;

/**
 * Apply a payment to an invoice and update user subscription
 */
export async function applyPaymentToInvoice(
  paymentId: number,
  invoiceId: number,
  adminId?: number
): Promise<{ success: boolean; error?: string }> {
  try {
    // Get the payment
    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, paymentId),
    });

    if (!payment) {
      return { success: false, error: 'Payment not found' };
    }

    if (payment.status === 'applied') {
      return { success: false, error: 'Payment already applied' };
    }

    // Get the invoice
    const invoice = await db.query.invoices.findFirst({
      where: eq(schema.invoices.id, invoiceId),
    });

    if (!invoice) {
      return { success: false, error: 'Invoice not found' };
    }

    if (invoice.status === 'paid') {
      return { success: false, error: 'Invoice already paid' };
    }

    // Get the subscription plan
    const plan = invoice.planId ? await db.query.subscriptionPlans.findFirst({
      where: eq(schema.subscriptionPlans.id, invoice.planId),
    }) : null;

    const now = new Date();

    // Update payment status
    await db.update(schema.payments)
      .set({
        status: 'applied',
        invoiceId,
        userId: invoice.userId,
        processedAt: now,
        processedBy: adminId,
        updatedAt: now,
      })
      .where(eq(schema.payments.id, paymentId));

    // Update invoice status
    await db.update(schema.invoices)
      .set({
        status: 'paid',
        paidAt: now,
        paymentId,
        updatedAt: now,
      })
      .where(eq(schema.invoices.id, invoiceId));

    // Calculate subscription end date
    let newEndDate: Date | null = null;
    let newStatus: SubscriptionStatus = 'active';

    if (plan) {
      if (plan.durationDays === null) {
        // Lifetime subscription
        newStatus = 'lifetime';
        newEndDate = null;
      } else {
        // Calculate new end date from today or current end date (whichever is later)
        const user = await db.query.users.findFirst({
          where: eq(schema.users.id, invoice.userId),
        });

        const currentEndDate = user?.subscriptionEndDate;
        const baseDate = currentEndDate && currentEndDate > now ? currentEndDate : now;
        newEndDate = new Date(baseDate);
        newEndDate.setDate(newEndDate.getDate() + plan.durationDays);
      }
    }

    // Update user subscription fields
    const updateData: Record<string, unknown> = {
      subscriptionStatus: newStatus,
      subscriptionPlanId: invoice.planId,
      totalPaidCAD: sql`${schema.users.totalPaidCAD} + ${payment.amountCAD}`,
    };

    if (newStatus === 'lifetime') {
      updateData.lifetimeMember = true;
      updateData.subscriptionEndDate = null;
    } else if (newEndDate) {
      updateData.subscriptionEndDate = newEndDate;
    }

    await db.update(schema.users)
      .set(updateData)
      .where(eq(schema.users.id, invoice.userId));

    // Update or create user subscription record
    const existingSub = await db.query.userSubscriptions.findFirst({
      where: eq(schema.userSubscriptions.userId, invoice.userId),
    });

    if (existingSub) {
      await db.update(schema.userSubscriptions)
        .set({
          planId: invoice.planId,
          status: newStatus,
          startDate: existingSub.startDate || now,
          endDate: newEndDate,
          gracePeriodEndDate: null,
          lastPaymentId: paymentId,
          updatedAt: now,
        })
        .where(eq(schema.userSubscriptions.id, existingSub.id));
    } else {
      await db.insert(schema.userSubscriptions).values({
        userId: invoice.userId,
        planId: invoice.planId,
        status: newStatus,
        startDate: now,
        endDate: newEndDate,
        lastPaymentId: paymentId,
        createdAt: now,
      });
    }

    // Log audit entry
    await db.insert(schema.paymentAuditLog).values({
      paymentId,
      invoiceId,
      userId: invoice.userId,
      action: 'applied',
      newState: { paymentStatus: 'applied', invoiceStatus: 'paid', subscriptionStatus: newStatus },
      performedBy: adminId,
      createdAt: now,
    });

    console.log('[SubscriptionManager] Payment applied:', {
      paymentId,
      invoiceId,
      userId: invoice.userId,
      newStatus,
      newEndDate,
    });

    return { success: true };
  } catch (error) {
    console.error('[SubscriptionManager] Failed to apply payment:', error);
    return { success: false, error: 'Failed to apply payment' };
  }
}

/**
 * Extend a user's subscription manually (admin action)
 */
export async function extendSubscription(
  userId: number,
  daysToAdd: number,
  adminId: number,
  notes?: string
): Promise<{ success: boolean; newEndDate?: Date; error?: string }> {
  try {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    if (user.subscriptionStatus === 'lifetime') {
      return { success: false, error: 'User has lifetime subscription' };
    }

    const now = new Date();
    const currentEndDate = user.subscriptionEndDate;
    const baseDate = currentEndDate && currentEndDate > now ? currentEndDate : now;
    const newEndDate = new Date(baseDate);
    newEndDate.setDate(newEndDate.getDate() + daysToAdd);

    await db.update(schema.users)
      .set({
        subscriptionStatus: 'active',
        subscriptionEndDate: newEndDate,
      })
      .where(eq(schema.users.id, userId));

    // Update subscription record
    const existingSub = await db.query.userSubscriptions.findFirst({
      where: eq(schema.userSubscriptions.userId, userId),
    });

    if (existingSub) {
      await db.update(schema.userSubscriptions)
        .set({
          status: 'active',
          endDate: newEndDate,
          gracePeriodEndDate: null,
          updatedAt: now,
        })
        .where(eq(schema.userSubscriptions.id, existingSub.id));
    }

    // Log audit entry
    await db.insert(schema.paymentAuditLog).values({
      userId,
      action: 'manual_extend',
      previousState: { subscriptionStatus: user.subscriptionStatus, endDate: user.subscriptionEndDate },
      newState: { subscriptionStatus: 'active', endDate: newEndDate },
      performedBy: adminId,
      notes: notes || `Extended subscription by ${daysToAdd} days`,
      createdAt: now,
    });

    return { success: true, newEndDate };
  } catch (error) {
    console.error('[SubscriptionManager] Failed to extend subscription:', error);
    return { success: false, error: 'Failed to extend subscription' };
  }
}

/**
 * Grant lifetime subscription to a user (admin action)
 */
export async function grantLifetime(
  userId: number,
  adminId: number,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
    });

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    if (user.subscriptionStatus === 'lifetime' || user.lifetimeMember) {
      return { success: false, error: 'User already has lifetime subscription' };
    }

    const now = new Date();

    await db.update(schema.users)
      .set({
        subscriptionStatus: 'lifetime',
        lifetimeMember: true,
        subscriptionEndDate: null,
      })
      .where(eq(schema.users.id, userId));

    // Update subscription record
    const existingSub = await db.query.userSubscriptions.findFirst({
      where: eq(schema.userSubscriptions.userId, userId),
    });

    if (existingSub) {
      await db.update(schema.userSubscriptions)
        .set({
          status: 'lifetime',
          endDate: null,
          gracePeriodEndDate: null,
          updatedAt: now,
        })
        .where(eq(schema.userSubscriptions.id, existingSub.id));
    } else {
      await db.insert(schema.userSubscriptions).values({
        userId,
        status: 'lifetime',
        startDate: now,
        endDate: null,
        createdAt: now,
      });
    }

    // Log audit entry
    await db.insert(schema.paymentAuditLog).values({
      userId,
      action: 'grant_lifetime',
      previousState: { subscriptionStatus: user.subscriptionStatus },
      newState: { subscriptionStatus: 'lifetime', lifetimeMember: true },
      performedBy: adminId,
      notes: notes || 'Granted lifetime subscription',
      createdAt: now,
    });

    return { success: true };
  } catch (error) {
    console.error('[SubscriptionManager] Failed to grant lifetime:', error);
    return { success: false, error: 'Failed to grant lifetime subscription' };
  }
}

/**
 * Update subscription statuses based on expiration dates
 * Should be called periodically (e.g., daily cron job)
 */
export async function updateExpiredSubscriptions(): Promise<{
  expiredToGrace: number;
  graceToDelinquent: number;
  overdueInvoices: number;
}> {
  const now = new Date();
  const results = { expiredToGrace: 0, graceToDelinquent: 0, overdueInvoices: 0 };

  try {
    // 1. Move expired 'active' subscriptions to 'grace_period'
    const expiredActive = await db.query.users.findMany({
      where: and(
        eq(schema.users.subscriptionStatus, 'active'),
        lt(schema.users.subscriptionEndDate, now)
      ),
    });

    for (const user of expiredActive) {
      const gracePeriodEnd = new Date(now);
      gracePeriodEnd.setDate(gracePeriodEnd.getDate() + GRACE_PERIOD_DAYS);

      await db.update(schema.users)
        .set({ subscriptionStatus: 'grace_period' })
        .where(eq(schema.users.id, user.id));

      // Update subscription record
      await db.update(schema.userSubscriptions)
        .set({
          status: 'grace_period',
          gracePeriodEndDate: gracePeriodEnd,
          updatedAt: now,
        })
        .where(eq(schema.userSubscriptions.userId, user.id));

      results.expiredToGrace++;
    }

    // 2. Move expired 'grace_period' subscriptions to 'delinquent'
    const expiredGrace = await db.query.userSubscriptions.findMany({
      where: and(
        eq(schema.userSubscriptions.status, 'grace_period'),
        lt(schema.userSubscriptions.gracePeriodEndDate, now)
      ),
    });

    for (const sub of expiredGrace) {
      await db.update(schema.users)
        .set({ subscriptionStatus: 'delinquent' })
        .where(eq(schema.users.id, sub.userId));

      await db.update(schema.userSubscriptions)
        .set({
          status: 'delinquent',
          updatedAt: now,
        })
        .where(eq(schema.userSubscriptions.id, sub.id));

      results.graceToDelinquent++;
    }

    // 3. Mark overdue invoices
    const overdueInvoices = await db.update(schema.invoices)
      .set({
        status: 'overdue',
        updatedAt: now,
      })
      .where(and(
        eq(schema.invoices.status, 'pending'),
        lt(schema.invoices.dueDate, now)
      ))
      .returning({ id: schema.invoices.id });

    results.overdueInvoices = overdueInvoices.length;

    console.log('[SubscriptionManager] Updated expired subscriptions:', results);
    return results;
  } catch (error) {
    console.error('[SubscriptionManager] Failed to update expired subscriptions:', error);
    return results;
  }
}

/**
 * Get subscription status summary for dashboard
 */
export async function getSubscriptionStats(): Promise<{
  activeCount: number;
  gracePeriodCount: number;
  delinquentCount: number;
  lifetimeCount: number;
  noneCount: number;
  totalRevenue: number;
  thisMonthRevenue: number;
}> {
  const statusResult = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE subscription_status = 'active') as active_count,
      COUNT(*) FILTER (WHERE subscription_status = 'grace_period') as grace_period_count,
      COUNT(*) FILTER (WHERE subscription_status = 'delinquent') as delinquent_count,
      COUNT(*) FILTER (WHERE subscription_status = 'lifetime') as lifetime_count,
      COUNT(*) FILTER (WHERE subscription_status = 'none' OR subscription_status IS NULL) as none_count
    FROM users
  `);

  const revenueResult = await db.execute(sql`
    SELECT
      COALESCE(SUM(amount_cad), 0) as total_revenue,
      COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE) THEN amount_cad ELSE 0 END), 0) as this_month_revenue
    FROM payments
    WHERE status = 'applied'
  `);

  // db.execute returns { rows: [...] } for pg driver
  const statusCounts = (statusResult as { rows: Record<string, unknown>[] }).rows?.[0] || statusResult[0] || {};
  const revenueStats = (revenueResult as { rows: Record<string, unknown>[] }).rows?.[0] || revenueResult[0] || {};

  return {
    activeCount: Number(statusCounts.active_count) || 0,
    gracePeriodCount: Number(statusCounts.grace_period_count) || 0,
    delinquentCount: Number(statusCounts.delinquent_count) || 0,
    lifetimeCount: Number(statusCounts.lifetime_count) || 0,
    noneCount: Number(statusCounts.none_count) || 0,
    totalRevenue: Number(revenueStats.total_revenue) || 0,
    thisMonthRevenue: Number(revenueStats.this_month_revenue) || 0,
  };
}

/**
 * Check if a user has valid subscription (for access control)
 */
export async function checkUserSubscriptionAccess(userId: number): Promise<{
  hasAccess: boolean;
  status: SubscriptionStatus;
  endDate: Date | null;
  isGracePeriod: boolean;
  daysRemaining: number | null;
}> {
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, userId),
  });

  if (!user) {
    return {
      hasAccess: false,
      status: 'none',
      endDate: null,
      isGracePeriod: false,
      daysRemaining: null,
    };
  }

  const status = (user.subscriptionStatus || 'none') as SubscriptionStatus;
  const hasAccess = ['active', 'grace_period', 'lifetime'].includes(status);
  const isGracePeriod = status === 'grace_period';

  let daysRemaining: number | null = null;
  if (user.subscriptionEndDate) {
    const now = new Date();
    const msRemaining = user.subscriptionEndDate.getTime() - now.getTime();
    daysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));
  }

  return {
    hasAccess,
    status,
    endDate: user.subscriptionEndDate,
    isGracePeriod,
    daysRemaining,
  };
}
