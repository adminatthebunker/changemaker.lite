/**
 * User Matcher Service
 *
 * Matches payments to users based on email, username in message, and fuzzy matching.
 */

import { db, schema } from '../db/index.js';
import { eq, ilike, or } from 'drizzle-orm';
import { getDigestTextModel } from './modelSettings.js';
import type { ParsedPayment } from './paymentParser.js';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://ollama:11434';

export interface UserMatch {
  userId: number;
  username: string;
  email: string;
  confidence: number;      // 0.0-1.0
  matchMethod: string;     // 'email_exact', 'username_message', 'username_fuzzy', 'llm'
  matchReason: string;     // Human-readable explanation
}

export interface MatchResult {
  matches: UserMatch[];
  bestMatch: UserMatch | null;
  autoApply: boolean;      // Should this be auto-applied?
  requiresReview: boolean;
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Calculate string similarity (0.0-1.0)
 */
function stringSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const distance = levenshteinDistance(a.toLowerCase(), b.toLowerCase());
  return 1 - (distance / maxLen);
}

/**
 * Extract potential usernames from a message
 */
function extractPotentialUsernames(message: string): string[] {
  if (!message) return [];

  const usernames: string[] = [];

  // Pattern 1: Quoted strings
  const quotedMatches = message.match(/["']([^"']+)["']/g);
  if (quotedMatches) {
    quotedMatches.forEach(m => {
      const cleaned = m.replace(/["']/g, '').trim();
      if (cleaned.length >= 3 && cleaned.length <= 30 && /^[a-zA-Z0-9_-]+$/.test(cleaned)) {
        usernames.push(cleaned);
      }
    });
  }

  // Pattern 2: Words that look like usernames (alphanumeric with _ or -)
  const wordMatches = message.match(/\b[a-zA-Z][a-zA-Z0-9_-]{2,29}\b/g);
  if (wordMatches) {
    wordMatches.forEach(w => {
      // Exclude common words
      const excludeWords = ['the', 'and', 'for', 'from', 'with', 'this', 'that', 'your', 'payment', 'transfer', 'interac', 'sent', 'received'];
      if (!excludeWords.includes(w.toLowerCase())) {
        usernames.push(w);
      }
    });
  }

  // Pattern 3: @mentions
  const mentionMatches = message.match(/@([a-zA-Z0-9_-]+)/g);
  if (mentionMatches) {
    mentionMatches.forEach(m => {
      usernames.push(m.substring(1)); // Remove @
    });
  }

  // Deduplicate and return
  return [...new Set(usernames)];
}

/**
 * Match payment to users by email (exact match)
 */
async function matchByEmail(senderEmail: string): Promise<UserMatch[]> {
  if (!senderEmail || senderEmail.includes('needs-review') || senderEmail.includes('unknown_')) {
    return [];
  }

  const users = await db.query.users.findMany({
    where: eq(schema.users.email, senderEmail.toLowerCase()),
  });

  return users.map(user => ({
    userId: user.id,
    username: user.username,
    email: user.email,
    confidence: 0.95,
    matchMethod: 'email_exact',
    matchReason: `Email exactly matches: ${senderEmail}`,
  }));
}

/**
 * Match payment to users by username in message (exact match)
 */
async function matchByUsernameExact(message: string): Promise<UserMatch[]> {
  const potentialUsernames = extractPotentialUsernames(message);
  if (potentialUsernames.length === 0) return [];

  const matches: UserMatch[] = [];

  for (const username of potentialUsernames) {
    const users = await db.query.users.findMany({
      where: eq(schema.users.username, username),
    });

    users.forEach(user => {
      matches.push({
        userId: user.id,
        username: user.username,
        email: user.email,
        confidence: 0.90,
        matchMethod: 'username_message',
        matchReason: `Username "${username}" found in payment message`,
      });
    });
  }

  return matches;
}

/**
 * Match payment to users by username fuzzy match
 */
async function matchByUsernameFuzzy(message: string): Promise<UserMatch[]> {
  const potentialUsernames = extractPotentialUsernames(message);
  if (potentialUsernames.length === 0) return [];

  // Get all usernames from DB (limited set for fuzzy matching)
  const allUsers = await db.query.users.findMany({
    columns: { id: true, username: true, email: true },
  });

  const matches: UserMatch[] = [];

  for (const potential of potentialUsernames) {
    for (const user of allUsers) {
      const similarity = stringSimilarity(potential, user.username);
      if (similarity >= 0.7 && similarity < 1.0) { // Fuzzy but not exact
        matches.push({
          userId: user.id,
          username: user.username,
          email: user.email,
          confidence: similarity * 0.8, // Scale down for fuzzy matches
          matchMethod: 'username_fuzzy',
          matchReason: `Username "${user.username}" is similar to "${potential}" in message (${Math.round(similarity * 100)}% match)`,
        });
      }
    }
  }

  return matches;
}

/**
 * Use LLM to extract username from message
 */
async function matchByLLM(payment: ParsedPayment): Promise<UserMatch[]> {
  if (!payment.customMessage) return [];

  const LLM_PROMPT = `Given this payment message from an Interac e-transfer, identify any username or account identifier the sender might be specifying. The username would be 3-30 characters, alphanumeric with underscores or hyphens.

Message: "${payment.customMessage}"

If you can identify a likely username, respond with ONLY that username (no quotes, no explanation).
If you cannot identify a username, respond with "NONE".`;

  try {
    const textModel = await getDigestTextModel();
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: textModel,
        prompt: LLM_PROMPT,
        stream: false,
        think: false,
        options: { temperature: 0.1 },
      }),
    });

    if (!response.ok) return [];

    const result = await response.json();
    const extractedUsername = result.response.trim();

    if (extractedUsername === 'NONE' || extractedUsername.length < 3 || extractedUsername.length > 30) {
      return [];
    }

    // Clean the response
    const cleanUsername = extractedUsername.replace(/["'`]/g, '').trim();

    // Try to find this user
    const users = await db.query.users.findMany({
      where: or(
        eq(schema.users.username, cleanUsername),
        ilike(schema.users.username, cleanUsername)
      ),
    });

    return users.map(user => ({
      userId: user.id,
      username: user.username,
      email: user.email,
      confidence: 0.75,
      matchMethod: 'llm',
      matchReason: `LLM extracted username "${cleanUsername}" from payment message`,
    }));
  } catch (error) {
    console.error('[UserMatcher] LLM matching failed:', error);
    return [];
  }
}

/**
 * Deduplicate matches, keeping highest confidence for each user
 */
function deduplicateMatches(matches: UserMatch[]): UserMatch[] {
  const userMap = new Map<number, UserMatch>();

  for (const match of matches) {
    const existing = userMap.get(match.userId);
    if (!existing || match.confidence > existing.confidence) {
      userMap.set(match.userId, match);
    }
  }

  return Array.from(userMap.values()).sort((a, b) => b.confidence - a.confidence);
}

/**
 * Match a payment to users
 */
export async function matchPaymentToUsers(payment: ParsedPayment): Promise<MatchResult> {
  console.log('[UserMatcher] Matching payment:', {
    senderEmail: payment.senderEmail,
    amount: payment.amount,
    message: payment.customMessage?.substring(0, 50),
  });

  const allMatches: UserMatch[] = [];

  // 1. Try exact email match (highest confidence)
  const emailMatches = await matchByEmail(payment.senderEmail);
  allMatches.push(...emailMatches);

  // 2. Try exact username match from message
  if (payment.customMessage) {
    const usernameMatches = await matchByUsernameExact(payment.customMessage);
    allMatches.push(...usernameMatches);

    // 3. Try fuzzy username match
    const fuzzyMatches = await matchByUsernameFuzzy(payment.customMessage);
    allMatches.push(...fuzzyMatches);
  }

  // 4. If still no good matches, try LLM extraction
  if (allMatches.filter(m => m.confidence >= 0.7).length === 0 && payment.customMessage) {
    const llmMatches = await matchByLLM(payment);
    allMatches.push(...llmMatches);
  }

  // Deduplicate and sort by confidence
  const matches = deduplicateMatches(allMatches);

  // Determine best match and auto-apply eligibility
  const bestMatch = matches.length > 0 ? matches[0] : null;
  const highConfidenceMatches = matches.filter(m => m.confidence >= 0.9);

  // Auto-apply if single high-confidence match
  const autoApply = highConfidenceMatches.length === 1 && bestMatch && bestMatch.confidence >= 0.9;

  // Requires review if no matches, multiple matches, or low confidence
  const requiresReview = matches.length === 0 ||
    matches.length > 1 ||
    !bestMatch ||
    bestMatch.confidence < 0.9;

  console.log('[UserMatcher] Match result:', {
    matchCount: matches.length,
    bestMatch: bestMatch ? `${bestMatch.username} (${bestMatch.confidence})` : null,
    autoApply,
    requiresReview,
  });

  return {
    matches,
    bestMatch,
    autoApply,
    requiresReview,
  };
}

/**
 * Get suggested users for manual matching (search)
 */
export async function searchUsersForMatching(query: string, limit = 10): Promise<Array<{ id: number; username: string; email: string }>> {
  if (!query || query.length < 2) return [];

  const users = await db.query.users.findMany({
    where: or(
      ilike(schema.users.username, `%${query}%`),
      ilike(schema.users.email, `%${query}%`)
    ),
    columns: { id: true, username: true, email: true },
    limit,
  });

  return users;
}
