/**
 * IMAP Poller Service
 *
 * Polls an IMAP inbox for new e-transfer notification emails.
 * Uses imapflow for modern, Promise-based IMAP access.
 */

import { ImapFlow } from 'imapflow';
import { simpleParser, ParsedMail } from 'mailparser';
import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { parsePaymentEmail, validateParsedPayment, type EmailPayload } from './paymentParser.js';
import { matchPaymentToUsers } from './userMatcher.js';
import { applyPaymentToInvoice } from './subscriptionManager.js';

// Configuration from environment
const IMAP_CONFIG = {
  host: process.env.PAYMENT_IMAP_HOST || '',
  port: parseInt(process.env.PAYMENT_IMAP_PORT || '993'),
  secure: process.env.PAYMENT_IMAP_TLS !== 'false',
  auth: {
    user: process.env.PAYMENT_IMAP_USER || '',
    pass: process.env.PAYMENT_IMAP_PASS || '',
  },
  logger: false, // Set to console for debugging
};

const POLL_INTERVAL_MS = parseInt(process.env.PAYMENT_POLL_INTERVAL_MS || '60000');
const PROCESSED_FOLDER = process.env.PAYMENT_PROCESSED_FOLDER || 'Processed';

let pollerInterval: NodeJS.Timeout | null = null;
let isPolling = false;
let lastPollTime: Date | null = null;
let lastError: string | null = null;

/**
 * Check if IMAP is configured
 */
export function isImapConfigured(): boolean {
  return !!(IMAP_CONFIG.host && IMAP_CONFIG.auth.user && IMAP_CONFIG.auth.pass);
}

/**
 * Get IMAP configuration status (masked password)
 */
export function getImapStatus(): {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  secure: boolean;
  pollInterval: number;
  isPolling: boolean;
  lastPollTime: Date | null;
  lastError: string | null;
} {
  return {
    configured: isImapConfigured(),
    host: IMAP_CONFIG.host || 'not configured',
    port: IMAP_CONFIG.port,
    user: IMAP_CONFIG.auth.user || 'not configured',
    secure: IMAP_CONFIG.secure,
    pollInterval: POLL_INTERVAL_MS,
    isPolling,
    lastPollTime,
    lastError,
  };
}

/**
 * Convert ParsedMail to EmailPayload
 */
function mailToPayload(mail: ParsedMail): EmailPayload {
  return {
    from: mail.from?.value[0]?.address || '',
    fromName: mail.from?.value[0]?.name,
    to: mail.to ? (Array.isArray(mail.to) ? mail.to[0]?.value[0]?.address : mail.to.value[0]?.address) || '' : '',
    subject: mail.subject || '',
    textBody: mail.text,
    htmlBody: mail.html || undefined,
    date: mail.date?.toISOString() || new Date().toISOString(),
    messageId: mail.messageId,
    headers: Object.fromEntries(mail.headers || []),
  };
}

/**
 * Process a single email
 */
async function processEmail(mail: ParsedMail, messageUid: number): Promise<{
  processed: boolean;
  paymentId?: number;
  autoApplied: boolean;
  error?: string;
}> {
  const payload = mailToPayload(mail);

  console.log('[ImapPoller] Processing email:', {
    uid: messageUid,
    from: payload.from,
    subject: payload.subject?.substring(0, 50),
  });

  // Parse the payment
  const parsed = await parsePaymentEmail(payload);

  if (!parsed) {
    console.log('[ImapPoller] Could not parse as payment email');
    return { processed: false, autoApplied: false, error: 'Not a valid payment email' };
  }

  // Validate parsed data
  const validation = validateParsedPayment(parsed);

  // Check for duplicate reference number
  if (parsed.referenceNumber) {
    const existing = await db.query.payments.findFirst({
      where: eq(schema.payments.referenceNumber, parsed.referenceNumber),
    });

    if (existing) {
      console.log('[ImapPoller] Duplicate reference number:', parsed.referenceNumber);
      return { processed: false, autoApplied: false, error: 'Duplicate payment reference' };
    }
  }

  // Match to users
  const matchResult = await matchPaymentToUsers(parsed);

  const now = new Date();

  // Insert payment record
  const [insertedPayment] = await db.insert(schema.payments).values({
    senderEmail: parsed.senderEmail,
    senderName: parsed.senderName,
    amountCAD: parsed.amount,
    referenceNumber: parsed.referenceNumber,
    customMessage: parsed.customMessage,
    status: matchResult.autoApply ? 'matched' : 'unmatched',
    matchConfidence: matchResult.bestMatch?.confidence || null,
    matchMethod: matchResult.bestMatch?.matchMethod || null,
    userId: matchResult.bestMatch?.userId || null,
    rawEmailJson: payload,
    receivedAt: mail.date || now,
    createdAt: now,
  }).returning({ id: schema.payments.id });

  // Log creation
  await db.insert(schema.paymentAuditLog).values({
    paymentId: insertedPayment.id,
    userId: matchResult.bestMatch?.userId || null,
    action: 'created',
    newState: {
      status: matchResult.autoApply ? 'matched' : 'unmatched',
      amount: parsed.amount,
      senderEmail: parsed.senderEmail,
      matchMethod: matchResult.bestMatch?.matchMethod,
      matchConfidence: matchResult.bestMatch?.confidence,
      validationIssues: validation.issues,
    },
    createdAt: now,
  });

  let autoApplied = false;

  // If auto-apply and we have a matching invoice, apply it
  if (matchResult.autoApply && matchResult.bestMatch) {
    // Find pending invoice for this user with matching amount
    const pendingInvoice = await db.query.invoices.findFirst({
      where: eq(schema.invoices.userId, matchResult.bestMatch.userId),
      orderBy: (invoices, { asc }) => [asc(invoices.dueDate)],
    });

    if (pendingInvoice && pendingInvoice.status === 'pending') {
      const result = await applyPaymentToInvoice(insertedPayment.id, pendingInvoice.id);
      if (result.success) {
        autoApplied = true;
        console.log('[ImapPoller] Auto-applied payment to invoice:', pendingInvoice.id);
      }
    }
  }

  console.log('[ImapPoller] Payment processed:', {
    paymentId: insertedPayment.id,
    amount: parsed.amount / 100,
    matched: !!matchResult.bestMatch,
    autoApplied,
  });

  return {
    processed: true,
    paymentId: insertedPayment.id,
    autoApplied,
  };
}

/**
 * Poll the inbox for new emails
 */
export async function pollInbox(): Promise<{
  success: boolean;
  emailsProcessed: number;
  paymentsCreated: number;
  autoApplied: number;
  errors: string[];
}> {
  if (!isImapConfigured()) {
    return {
      success: false,
      emailsProcessed: 0,
      paymentsCreated: 0,
      autoApplied: 0,
      errors: ['IMAP not configured'],
    };
  }

  if (isPolling) {
    return {
      success: false,
      emailsProcessed: 0,
      paymentsCreated: 0,
      autoApplied: 0,
      errors: ['Poll already in progress'],
    };
  }

  isPolling = true;
  const errors: string[] = [];
  let emailsProcessed = 0;
  let paymentsCreated = 0;
  let autoApplied = 0;

  const client = new ImapFlow(IMAP_CONFIG);

  try {
    await client.connect();
    console.log('[ImapPoller] Connected to IMAP server');

    // Select INBOX
    const mailbox = await client.mailboxOpen('INBOX');
    console.log('[ImapPoller] Mailbox opened:', mailbox.exists, 'messages');

    // Search for unseen messages
    const messages = client.fetch({ seen: false }, {
      uid: true,
      envelope: true,
      source: true,
    });

    const toProcess: Array<{ uid: number; source: Buffer }> = [];

    for await (const message of messages) {
      if (message.source) {
        toProcess.push({
          uid: message.uid,
          source: message.source,
        });
      }
    }

    console.log('[ImapPoller] Found', toProcess.length, 'unread messages');

    // Process each message
    for (const msg of toProcess) {
      try {
        const parsed = await simpleParser(msg.source);
        const result = await processEmail(parsed, msg.uid);

        emailsProcessed++;

        if (result.processed) {
          paymentsCreated++;
          if (result.autoApplied) {
            autoApplied++;
          }

          // Mark as seen
          await client.messageFlagsAdd({ uid: msg.uid }, ['\\Seen']);

          // Optionally move to processed folder
          try {
            // Check if folder exists, create if not
            const folders = await client.list();
            const processedExists = folders.some(f => f.path === PROCESSED_FOLDER);
            if (!processedExists) {
              await client.mailboxCreate(PROCESSED_FOLDER);
            }
            await client.messageMove({ uid: msg.uid }, PROCESSED_FOLDER);
          } catch (moveError) {
            // If can't move, just leave as read in INBOX
            console.warn('[ImapPoller] Could not move to processed folder:', moveError);
          }
        } else if (result.error) {
          errors.push(`UID ${msg.uid}: ${result.error}`);
          // Mark as seen even if not processed (to avoid reprocessing)
          await client.messageFlagsAdd({ uid: msg.uid }, ['\\Seen']);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        errors.push(`UID ${msg.uid}: ${errorMsg}`);
        console.error('[ImapPoller] Error processing message:', err);
      }
    }

    lastPollTime = new Date();
    lastError = null;

    console.log('[ImapPoller] Poll complete:', {
      emailsProcessed,
      paymentsCreated,
      autoApplied,
      errors: errors.length,
    });

    return {
      success: true,
      emailsProcessed,
      paymentsCreated,
      autoApplied,
      errors,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    lastError = errorMsg;
    console.error('[ImapPoller] Poll failed:', error);

    return {
      success: false,
      emailsProcessed,
      paymentsCreated,
      autoApplied,
      errors: [errorMsg, ...errors],
    };
  } finally {
    isPolling = false;
    try {
      await client.logout();
    } catch {
      // Ignore logout errors
    }
  }
}

/**
 * Start the polling interval
 */
export function startPolling(): void {
  if (!isImapConfigured()) {
    console.log('[ImapPoller] IMAP not configured, polling disabled');
    return;
  }

  if (pollerInterval) {
    console.log('[ImapPoller] Polling already started');
    return;
  }

  console.log('[ImapPoller] Starting polling every', POLL_INTERVAL_MS / 1000, 'seconds');

  // Initial poll
  pollInbox().catch(err => console.error('[ImapPoller] Initial poll error:', err));

  // Set up interval
  pollerInterval = setInterval(() => {
    pollInbox().catch(err => console.error('[ImapPoller] Poll error:', err));
  }, POLL_INTERVAL_MS);
}

/**
 * Stop the polling interval
 */
export function stopPolling(): void {
  if (pollerInterval) {
    clearInterval(pollerInterval);
    pollerInterval = null;
    console.log('[ImapPoller] Polling stopped');
  }
}

/**
 * Test IMAP connection
 */
export async function testConnection(): Promise<{ success: boolean; error?: string; mailboxCount?: number }> {
  if (!isImapConfigured()) {
    return { success: false, error: 'IMAP not configured' };
  }

  const client = new ImapFlow(IMAP_CONFIG);

  try {
    await client.connect();
    const mailbox = await client.mailboxOpen('INBOX');
    await client.logout();

    return {
      success: true,
      mailboxCount: mailbox.exists,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: errorMsg };
  }
}
