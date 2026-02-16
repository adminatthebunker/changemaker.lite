/**
 * Payment Parser Service
 *
 * Parses Interac e-transfer email notifications to extract payment information.
 * Uses regex patterns for most cases, with LLM fallback for edge cases.
 */

import { getDigestTextModel } from './modelSettings.js';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://ollama:11434';

export interface ParsedPayment {
  senderEmail: string;
  senderName: string | null;
  amount: number;           // In cents
  referenceNumber: string | null;
  customMessage: string | null;
  confidence: number;       // 0.0-1.0
  method: 'regex' | 'llm' | 'hybrid';
}

export interface EmailPayload {
  from: string;
  fromName?: string;
  to: string;
  subject: string;
  textBody?: string;
  htmlBody?: string;
  date: string;
  headers?: Record<string, string>;
  messageId?: string;
}

// Interac e-transfer patterns (Canadian banks)
const INTERAC_PATTERNS = {
  // Verify email is from Interac notification system
  isInterac: /notify@payments\.interac\.ca|interac.*e-?transfer/i,

  // Amount patterns: "$100.00", "100,00 $", "CAD 100.00", "$1,234.56"
  amount: [
    /\$\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
    /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*\$/,
    /CAD\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*CAD/i,
  ],

  // Reference/confirmation number patterns
  reference: [
    /reference[:\s#]*([A-Z0-9]{8,20})/i,
    /confirmation[:\s#]*([A-Z0-9]{8,20})/i,
    /transaction[:\s#]*([A-Z0-9]{8,20})/i,
    /ref[:\s#]*([A-Z0-9]{8,20})/i,
  ],

  // Sender name patterns (appears in email body)
  senderName: [
    /(?:from|sent\s+by)[:\s]+([A-Za-z\s]{2,50}?)(?:\s*<|\s*sent|\s*has|\.|$)/i,
    /([A-Za-z\s]{2,50}?)\s+(?:sent\s+you|has\s+sent)/i,
  ],

  // Original sender email (may be in body or headers)
  senderEmail: [
    /(?:from|sender)[:\s]+.*?<([^>]+@[^>]+)>/i,
    /(?:reply[- ]?to|contact)[:\s]+([^\s<]+@[^\s>]+)/i,
  ],

  // Custom message patterns (user-entered message)
  customMessage: [
    /(?:message|note|memo)[:\s]*["']?([^"'\n]+)["']?/i,
    /(?:personal\s+)?(?:message|note)[:\s]*(.+?)(?:\n|$)/i,
  ],
};

/**
 * Strip HTML tags from content
 */
function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse amount string to cents
 */
function parseAmountToCents(amountStr: string): number {
  // Remove currency symbols and whitespace
  const cleaned = amountStr.replace(/[$CAD\s]/gi, '').replace(/,/g, '');
  const amount = parseFloat(cleaned);
  if (isNaN(amount)) return 0;
  return Math.round(amount * 100);
}

/**
 * Parse Interac e-transfer email using regex patterns
 */
export function parseInteracEmailRegex(payload: EmailPayload): ParsedPayment | null {
  const content = payload.textBody || stripHtml(payload.htmlBody || '');
  const subject = payload.subject || '';
  const fullText = `${subject}\n${content}`;

  // Check if this looks like an Interac email
  if (!INTERAC_PATTERNS.isInterac.test(fullText) && !INTERAC_PATTERNS.isInterac.test(payload.from)) {
    console.log('[PaymentParser] Email does not appear to be from Interac');
    return null;
  }

  let confidence = 0.5; // Base confidence for being an Interac email

  // Extract amount
  let amount = 0;
  for (const pattern of INTERAC_PATTERNS.amount) {
    const match = fullText.match(pattern);
    if (match) {
      amount = parseAmountToCents(match[1]);
      if (amount > 0) {
        confidence += 0.2;
        break;
      }
    }
  }

  // Also try extracting from subject line specifically
  if (amount === 0) {
    for (const pattern of INTERAC_PATTERNS.amount) {
      const match = subject.match(pattern);
      if (match) {
        amount = parseAmountToCents(match[1]);
        if (amount > 0) {
          confidence += 0.2;
          break;
        }
      }
    }
  }

  // Extract reference number
  let referenceNumber: string | null = null;
  for (const pattern of INTERAC_PATTERNS.reference) {
    const match = fullText.match(pattern);
    if (match) {
      referenceNumber = match[1].toUpperCase();
      confidence += 0.15;
      break;
    }
  }

  // Extract sender name
  let senderName: string | null = null;
  for (const pattern of INTERAC_PATTERNS.senderName) {
    const match = fullText.match(pattern);
    if (match) {
      senderName = match[1].trim();
      // Clean up the name
      if (senderName && senderName.length > 2 && senderName.length < 50) {
        confidence += 0.1;
        break;
      }
      senderName = null;
    }
  }

  // Extract sender email (original sender, not notify@interac)
  let senderEmail = '';
  for (const pattern of INTERAC_PATTERNS.senderEmail) {
    const match = fullText.match(pattern);
    if (match && !match[1].includes('interac.ca')) {
      senderEmail = match[1].toLowerCase();
      confidence += 0.1;
      break;
    }
  }

  // If no sender email found in body, try to extract from name match
  if (!senderEmail && payload.fromName) {
    // We don't have the original sender's email - mark as needing manual review
    senderEmail = `unknown_${Date.now()}@needs-review.local`;
  }

  // Extract custom message
  let customMessage: string | null = null;
  for (const pattern of INTERAC_PATTERNS.customMessage) {
    const match = fullText.match(pattern);
    if (match) {
      customMessage = match[1].trim();
      // Validate message is reasonable
      if (customMessage && customMessage.length > 0 && customMessage.length < 500) {
        break;
      }
      customMessage = null;
    }
  }

  return {
    senderEmail: senderEmail || `unknown_${Date.now()}@needs-review.local`,
    senderName,
    amount,
    referenceNumber,
    customMessage,
    confidence: Math.min(confidence, 1.0),
    method: 'regex',
  };
}

/**
 * LLM extraction prompt for payment emails
 */
const PAYMENT_EXTRACTION_PROMPT = `You are parsing an Interac e-Transfer email notification from a Canadian bank. Extract the following information and respond ONLY with a valid JSON object, no other text:

{
  "senderEmail": "the original sender's email address (NOT notify@payments.interac.ca)",
  "senderName": "the sender's full name",
  "amount": the amount as a decimal number (e.g., 10.00 not "$10.00"),
  "referenceNumber": "the transaction reference or confirmation number",
  "customMessage": "any personal message from the sender",
  "usernameHint": "if the message contains something that looks like a username, extract it here"
}

If a field cannot be determined, use null. Be precise with the amount (must be a number, not a string).

Email content:
---
{EMAIL_CONTENT}
---`;

/**
 * Parse payment email using LLM
 */
export async function parseInteracEmailLLM(payload: EmailPayload): Promise<ParsedPayment | null> {
  const content = payload.textBody || stripHtml(payload.htmlBody || '');
  const subject = payload.subject || '';
  const fullText = `Subject: ${subject}\n\nBody:\n${content}`;

  try {
    const textModel = await getDigestTextModel();
    const prompt = PAYMENT_EXTRACTION_PROMPT.replace('{EMAIL_CONTENT}', fullText.substring(0, 4000));

    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: textModel,
        prompt,
        stream: false,
        think: false,
        options: { temperature: 0.1 },
      }),
    });

    if (!response.ok) {
      console.error('[PaymentParser] LLM request failed:', response.status);
      return null;
    }

    const result = await response.json();

    // Extract JSON from response (may have extra text around it)
    const jsonMatch = result.response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('[PaymentParser] Could not extract JSON from LLM response');
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]);

    return {
      senderEmail: parsed.senderEmail || `unknown_${Date.now()}@needs-review.local`,
      senderName: parsed.senderName || null,
      amount: parsed.amount ? Math.round(parsed.amount * 100) : 0,
      referenceNumber: parsed.referenceNumber || null,
      customMessage: parsed.customMessage || parsed.usernameHint || null,
      confidence: 0.75, // LLM extraction has moderate confidence
      method: 'llm',
    };
  } catch (error) {
    console.error('[PaymentParser] LLM parsing failed:', error);
    return null;
  }
}

/**
 * Parse payment email using hybrid approach (regex primary, LLM fallback)
 */
export async function parsePaymentEmail(payload: EmailPayload): Promise<ParsedPayment | null> {
  console.log('[PaymentParser] Parsing email:', {
    from: payload.from,
    subject: payload.subject?.substring(0, 50),
  });

  // Try regex first
  const regexResult = parseInteracEmailRegex(payload);

  // If regex got good results, use them
  if (regexResult && regexResult.confidence >= 0.7 && regexResult.amount > 0) {
    console.log('[PaymentParser] Regex parsing successful, confidence:', regexResult.confidence);
    return regexResult;
  }

  // Fall back to LLM if regex confidence is low or missing critical fields
  console.log('[PaymentParser] Regex confidence low, trying LLM fallback');
  const llmResult = await parseInteracEmailLLM(payload);

  // If only LLM worked, use it
  if (!regexResult && llmResult) {
    return llmResult;
  }

  // If both have results, merge them (prefer regex for structured data, LLM for extracted text)
  if (regexResult && llmResult) {
    return {
      senderEmail: regexResult.senderEmail.includes('needs-review') ?
        (llmResult.senderEmail || regexResult.senderEmail) : regexResult.senderEmail,
      senderName: regexResult.senderName || llmResult.senderName,
      amount: regexResult.amount || llmResult.amount,
      referenceNumber: regexResult.referenceNumber || llmResult.referenceNumber,
      customMessage: llmResult.customMessage || regexResult.customMessage, // Prefer LLM for message extraction
      confidence: Math.max(regexResult.confidence, llmResult.confidence),
      method: 'hybrid',
    };
  }

  return regexResult;
}

/**
 * Validate parsed payment data
 */
export function validateParsedPayment(payment: ParsedPayment): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  if (!payment.senderEmail || payment.senderEmail.includes('needs-review')) {
    issues.push('Sender email could not be determined');
  }

  if (payment.amount <= 0) {
    issues.push('Amount could not be extracted or is zero');
  }

  if (payment.amount > 1000000) { // > $10,000
    issues.push('Amount unusually large - please verify');
  }

  if (!payment.referenceNumber) {
    issues.push('No reference number found');
  }

  if (payment.confidence < 0.6) {
    issues.push('Low parsing confidence - manual review recommended');
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
