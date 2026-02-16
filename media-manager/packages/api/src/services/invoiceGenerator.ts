/**
 * Invoice Generator Service
 *
 * Handles automatic and manual invoice generation.
 * Auto-generates invoices for subscriptions expiring soon.
 */

import { db, schema } from '../db/index.js';
import { eq, and, lt, gte, isNull, desc, sql } from 'drizzle-orm';

// Configuration
const DAYS_BEFORE_EXPIRY = 7; // Generate invoice this many days before subscription expires

let generatorInterval: NodeJS.Timeout | null = null;

/**
 * Generate the next invoice number
 */
export async function getNextInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;

  // Get the highest invoice number for this year
  const result = await db.execute(sql`
    SELECT invoice_number FROM invoices
    WHERE invoice_number LIKE ${prefix + '%'}
    ORDER BY invoice_number DESC
    LIMIT 1
  `);

  // db.execute returns { rows: [...] } for pg driver
  const rows = (result as { rows: Record<string, unknown>[] }).rows || result;
  const lastInvoice = Array.isArray(rows) ? rows[0] : null;

  let nextNum = 1;
  if (lastInvoice && lastInvoice.invoice_number) {
    const lastNum = parseInt(
      (lastInvoice.invoice_number as string).replace(prefix, ''),
      10
    );
    if (!isNaN(lastNum)) {
      nextNum = lastNum + 1;
    }
  }

  return `${prefix}${nextNum.toString().padStart(5, '0')}`;
}

/**
 * Create a manual invoice
 */
export async function createInvoice(params: {
  userId: number;
  planId?: number;
  amountCAD: number;
  dueDate: Date;
  description?: string;
  notes?: string;
}): Promise<{ success: boolean; invoiceId?: number; invoiceNumber?: string; error?: string }> {
  try {
    const invoiceNumber = await getNextInvoiceNumber();
    const now = new Date();

    // Verify user exists
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, params.userId),
    });

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    // Check for duplicate pending invoice for same user/plan
    if (params.planId) {
      const existingPending = await db.query.invoices.findFirst({
        where: and(
          eq(schema.invoices.userId, params.userId),
          eq(schema.invoices.planId, params.planId),
          eq(schema.invoices.status, 'pending')
        ),
      });

      if (existingPending) {
        return {
          success: false,
          error: 'User already has a pending invoice for this plan',
        };
      }
    }

    const [invoice] = await db.insert(schema.invoices).values({
      userId: params.userId,
      planId: params.planId,
      invoiceNumber,
      amountCAD: params.amountCAD,
      dueDate: params.dueDate,
      description: params.description,
      notes: params.notes,
      status: 'pending',
      createdAt: now,
    }).returning();

    console.log('[InvoiceGenerator] Created invoice:', {
      invoiceId: invoice.id,
      invoiceNumber,
      userId: params.userId,
      amount: params.amountCAD / 100,
    });

    return {
      success: true,
      invoiceId: invoice.id,
      invoiceNumber,
    };
  } catch (error) {
    console.error('[InvoiceGenerator] Failed to create invoice:', error);
    return { success: false, error: 'Failed to create invoice' };
  }
}

/**
 * Generate renewal invoices for subscriptions expiring soon
 */
export async function generateRenewalInvoices(): Promise<{
  generated: number;
  skipped: number;
  errors: string[];
}> {
  const results = {
    generated: 0,
    skipped: 0,
    errors: [] as string[],
  };

  const now = new Date();
  const cutoffDate = new Date(now);
  cutoffDate.setDate(cutoffDate.getDate() + DAYS_BEFORE_EXPIRY);

  try {
    // Find users with subscriptions expiring within the cutoff period
    // Exclude lifetime members and those already in grace/delinquent status
    const expiringUsers = await db.query.users.findMany({
      where: and(
        eq(schema.users.subscriptionStatus, 'active'),
        gte(schema.users.subscriptionEndDate, now),
        lt(schema.users.subscriptionEndDate, cutoffDate)
      ),
    });

    console.log('[InvoiceGenerator] Found', expiringUsers.length, 'users with expiring subscriptions');

    for (const user of expiringUsers) {
      // Check if user already has a pending invoice
      const existingInvoice = await db.query.invoices.findFirst({
        where: and(
          eq(schema.invoices.userId, user.id),
          eq(schema.invoices.status, 'pending')
        ),
      });

      if (existingInvoice) {
        results.skipped++;
        continue;
      }

      // Get the user's current plan
      if (!user.subscriptionPlanId) {
        results.skipped++;
        continue;
      }

      const plan = await db.query.subscriptionPlans.findFirst({
        where: eq(schema.subscriptionPlans.id, user.subscriptionPlanId),
      });

      if (!plan || !plan.isActive) {
        results.skipped++;
        continue;
      }

      // Calculate due date (day before subscription expires)
      const dueDate = new Date(user.subscriptionEndDate!);
      dueDate.setDate(dueDate.getDate() - 1);

      // Create the renewal invoice
      const result = await createInvoice({
        userId: user.id,
        planId: plan.id,
        amountCAD: plan.priceCAD,
        dueDate,
        description: `Subscription renewal: ${plan.displayName}`,
      });

      if (result.success) {
        results.generated++;
        // TODO: Send invoice email notification
      } else {
        results.errors.push(`User ${user.id}: ${result.error}`);
      }
    }

    console.log('[InvoiceGenerator] Renewal generation complete:', results);
    return results;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    results.errors.push(errorMsg);
    console.error('[InvoiceGenerator] Failed to generate renewal invoices:', error);
    return results;
  }
}

/**
 * Cancel an invoice
 */
export async function cancelInvoice(
  invoiceId: number,
  adminId?: number,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const invoice = await db.query.invoices.findFirst({
      where: eq(schema.invoices.id, invoiceId),
    });

    if (!invoice) {
      return { success: false, error: 'Invoice not found' };
    }

    if (invoice.status === 'paid') {
      return { success: false, error: 'Cannot cancel a paid invoice' };
    }

    if (invoice.status === 'cancelled') {
      return { success: false, error: 'Invoice already cancelled' };
    }

    await db.update(schema.invoices)
      .set({
        status: 'cancelled',
        notes: reason ? `${invoice.notes || ''}\nCancelled: ${reason}`.trim() : invoice.notes,
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, invoiceId));

    // Log audit entry
    await db.insert(schema.paymentAuditLog).values({
      invoiceId,
      userId: invoice.userId,
      action: 'invoice_cancelled',
      previousState: { status: invoice.status },
      newState: { status: 'cancelled' },
      performedBy: adminId,
      notes: reason,
      createdAt: new Date(),
    });

    return { success: true };
  } catch (error) {
    console.error('[InvoiceGenerator] Failed to cancel invoice:', error);
    return { success: false, error: 'Failed to cancel invoice' };
  }
}

/**
 * Update an invoice
 */
export async function updateInvoice(
  invoiceId: number,
  updates: {
    amountCAD?: number;
    dueDate?: Date;
    description?: string;
    notes?: string;
  },
  adminId?: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const invoice = await db.query.invoices.findFirst({
      where: eq(schema.invoices.id, invoiceId),
    });

    if (!invoice) {
      return { success: false, error: 'Invoice not found' };
    }

    if (invoice.status === 'paid' || invoice.status === 'cancelled') {
      return { success: false, error: 'Cannot update a paid or cancelled invoice' };
    }

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (updates.amountCAD !== undefined) updateData.amountCAD = updates.amountCAD;
    if (updates.dueDate !== undefined) updateData.dueDate = updates.dueDate;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.notes !== undefined) updateData.notes = updates.notes;

    await db.update(schema.invoices)
      .set(updateData)
      .where(eq(schema.invoices.id, invoiceId));

    // Log audit entry
    await db.insert(schema.paymentAuditLog).values({
      invoiceId,
      userId: invoice.userId,
      action: 'invoice_updated',
      previousState: {
        amountCAD: invoice.amountCAD,
        dueDate: invoice.dueDate,
        description: invoice.description,
      },
      newState: updates,
      performedBy: adminId,
      createdAt: new Date(),
    });

    return { success: true };
  } catch (error) {
    console.error('[InvoiceGenerator] Failed to update invoice:', error);
    return { success: false, error: 'Failed to update invoice' };
  }
}

/**
 * Get invoice statistics
 */
export async function getInvoiceStats(): Promise<{
  pendingCount: number;
  pendingTotal: number;
  overdueCount: number;
  overdueTotal: number;
  paidThisMonth: number;
  paidThisMonthTotal: number;
}> {
  const result = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending') as pending_count,
      COALESCE(SUM(amount_cad) FILTER (WHERE status = 'pending'), 0) as pending_total,
      COUNT(*) FILTER (WHERE status = 'overdue') as overdue_count,
      COALESCE(SUM(amount_cad) FILTER (WHERE status = 'overdue'), 0) as overdue_total,
      COUNT(*) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', CURRENT_DATE)) as paid_this_month,
      COALESCE(SUM(amount_cad) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', CURRENT_DATE)), 0) as paid_this_month_total
    FROM invoices
  `);

  // db.execute returns { rows: [...] } for pg driver
  const rows = (result as { rows: Record<string, unknown>[] }).rows || result;
  const stats = Array.isArray(rows) ? rows[0] || {} : {};

  return {
    pendingCount: Number((stats as Record<string, unknown>).pending_count) || 0,
    pendingTotal: Number((stats as Record<string, unknown>).pending_total) || 0,
    overdueCount: Number((stats as Record<string, unknown>).overdue_count) || 0,
    overdueTotal: Number((stats as Record<string, unknown>).overdue_total) || 0,
    paidThisMonth: Number((stats as Record<string, unknown>).paid_this_month) || 0,
    paidThisMonthTotal: Number((stats as Record<string, unknown>).paid_this_month_total) || 0,
  };
}

/**
 * Start the daily invoice generation job
 */
export function startInvoiceGenerator(): void {
  if (generatorInterval) {
    console.log('[InvoiceGenerator] Generator already running');
    return;
  }

  // Run daily at midnight
  const runDaily = () => {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);

    const msUntilMidnight = tomorrow.getTime() - now.getTime();

    setTimeout(() => {
      generateRenewalInvoices().catch(err =>
        console.error('[InvoiceGenerator] Generation error:', err)
      );
      // Set up next day
      generatorInterval = setInterval(() => {
        generateRenewalInvoices().catch(err =>
          console.error('[InvoiceGenerator] Generation error:', err)
        );
      }, 24 * 60 * 60 * 1000); // 24 hours
    }, msUntilMidnight);
  };

  console.log('[InvoiceGenerator] Starting daily invoice generator');
  runDaily();

  // Also run immediately on startup
  generateRenewalInvoices().catch(err =>
    console.error('[InvoiceGenerator] Initial generation error:', err)
  );
}

/**
 * Stop the invoice generator
 */
export function stopInvoiceGenerator(): void {
  if (generatorInterval) {
    clearInterval(generatorInterval);
    generatorInterval = null;
    console.log('[InvoiceGenerator] Generator stopped');
  }
}
