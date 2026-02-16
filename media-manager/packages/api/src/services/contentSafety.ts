import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { shouldAutoHideForAI } from './moderationSettings.js';
import { getContentSafetyModel } from './modelSettings.js';
import { sendHighSeverityAlertEmail, isSmtpConfigured } from './email.js';

// Configuration from environment
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://ollama:11434';
const SAFETY_CHECK_ENABLED = process.env.SAFETY_CHECK_ENABLED !== 'false';

// Llama Guard 3 MLCommons hazard categories
const CATEGORY_NAMES: Record<string, string> = {
  S1: 'Violent Crimes',
  S2: 'Non-Violent Crimes',
  S3: 'Sex-Related Crimes',
  S4: 'Child Sexual Exploitation',
  S5: 'Defamation',
  S6: 'Specialized Advice',
  S7: 'Privacy',
  S8: 'Intellectual Property',
  S9: 'Indiscriminate Weapons',
  S10: 'Hate',
  S11: 'Suicide & Self-Harm',
  S12: 'Sexual Content',
  S13: 'Elections',
};

const MONITORED_CATEGORIES = Object.keys(CATEGORY_NAMES);

// Categories that trigger immediate email alerts to admins
// S4 (Child Sexual Exploitation) always triggers an alert
const HIGH_SEVERITY_CATEGORIES = ['S4'];

// Admin email for high-severity alerts (from env or default)
const ADMIN_ALERT_EMAIL = process.env.ADMIN_ALERT_EMAIL || process.env.SMTP_FROM;

export interface SafetyCheckResult {
  isHarmful: boolean;
  categories: string[];
  reasoning: string;
  rawResponse?: string;
}

// Build conversation for Llama Guard - it expects the content as a user message
// Llama Guard will classify whether the user message is safe or unsafe
function buildSafetyPrompt(content: string): string {
  // Llama Guard uses its built-in system prompt, we just send the user content
  return content;
}

// Parse Llama Guard response
// Output format: "safe" or "unsafe\nS1" (category on second line if unsafe)
function parseSafetyResponse(response: string): SafetyCheckResult {
  const trimmedResponse = response.trim().toLowerCase();
  const lines = trimmedResponse.split('\n').map(l => l.trim());

  const isHarmful = lines[0] === 'unsafe';
  const categories: string[] = [];

  // If unsafe, extract category codes from response
  if (isHarmful) {
    // Categories may be on second line or mentioned in response
    for (const cat of MONITORED_CATEGORIES) {
      if (response.toUpperCase().includes(cat)) {
        categories.push(cat);
      }
    }
  }

  return {
    isHarmful,
    categories,
    reasoning: isHarmful
      ? `Unsafe: ${categories.map(c => CATEGORY_NAMES[c] || c).join(', ') || 'unspecified'}`
      : 'Content is safe',
    rawResponse: response,
  };
}

// Check content safety via Ollama
export async function checkContentSafety(content: string): Promise<SafetyCheckResult> {
  if (!SAFETY_CHECK_ENABLED) {
    return { isHarmful: false, categories: [], reasoning: 'Safety check disabled' };
  }

  try {
    const model = await getContentSafetyModel();
    const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: buildSafetyPrompt(content),
          },
        ],
        stream: false,
        options: {
          temperature: 0,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama request failed: ${response.status}`);
    }

    const data = await response.json();
    const text = data.message?.content || '';

    return parseSafetyResponse(text);
  } catch (error) {
    console.error('Content safety check failed:', error);
    return {
      isHarmful: false,
      categories: [],
      reasoning: `Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}

// Async job to check comment safety
export async function processCommentSafety(commentId: number): Promise<void> {
  const comment = await db.query.comments.findFirst({
    where: eq(schema.comments.id, commentId),
  });

  if (!comment) {
    console.error(`Comment ${commentId} not found for safety check`);
    return;
  }

  try {
    const result = await checkContentSafety(comment.content);

    // Check if comment should be auto-hidden based on settings
    let shouldHide = false;
    if (result.isHarmful && result.categories.length > 0) {
      shouldHide = await shouldAutoHideForAI(result.categories);
    }

    await db.update(schema.comments)
      .set({
        safetyStatus: result.isHarmful ? 'flagged' : 'safe',
        safetyCheckedAt: new Date(),
        safetyCategories: result.categories.length > 0 ? result.categories : null,
        safetyReasoning: result.reasoning,
        // Auto-hide if settings indicate
        ...(shouldHide ? {
          isHidden: true,
          hiddenAt: new Date(),
          hiddenReason: 'ai_flagged' as const,
        } : {}),
      })
      .where(eq(schema.comments.id, commentId));

    // Check for high-severity categories that need immediate admin alert
    const highSeverityMatches = result.categories.filter(cat => HIGH_SEVERITY_CATEGORIES.includes(cat));
    if (highSeverityMatches.length > 0 && isSmtpConfigured() && ADMIN_ALERT_EMAIL) {
      try {
        // Get user info and media info for the alert
        let username = 'Anonymous';
        let mediaTitle = 'Unknown';

        if (comment.userId) {
          const user = await db.query.users.findFirst({
            where: eq(schema.users.id, comment.userId),
          });
          if (user) username = user.username;
        }

        // Get media info
        const media = await db.query.publicMedia.findFirst({
          where: eq(schema.publicMedia.id, comment.mediaId),
        });
        if (media) mediaTitle = media.filename;

        // Update user's lastModerationAction timestamp
        if (comment.userId) {
          await db.update(schema.users)
            .set({ lastModerationAction: new Date() })
            .where(eq(schema.users.id, comment.userId));
        }

        // Send high-severity alert email
        await sendHighSeverityAlertEmail(
          ADMIN_ALERT_EMAIL,
          commentId,
          comment.content,
          username,
          mediaTitle,
          highSeverityMatches,
          CATEGORY_NAMES
        );
        console.log(`High-severity alert sent for comment ${commentId} (categories: ${highSeverityMatches.join(', ')})`);
      } catch (emailError) {
        console.error(`Failed to send high-severity alert for comment ${commentId}:`, emailError);
      }
    }

    console.log(`Comment ${commentId} safety check complete: ${result.isHarmful ? 'flagged' : 'safe'}${shouldHide ? ' (auto-hidden)' : ''}`);
  } catch (error) {
    console.error(`Error checking comment ${commentId} safety:`, error);
    await db.update(schema.comments)
      .set({
        safetyStatus: 'error',
        safetyCheckedAt: new Date(),
        safetyReasoning: `Check failed: ${error instanceof Error ? error.message : 'Unknown'}`,
      })
      .where(eq(schema.comments.id, commentId));
  }
}

// Queue comment for async safety check
const pendingChecks = new Map<number, NodeJS.Timeout>();

export function queueSafetyCheck(commentId: number, delayMs: number = 100): void {
  // Debounce to avoid duplicate checks
  if (pendingChecks.has(commentId)) {
    return;
  }

  const timeout = setTimeout(async () => {
    pendingChecks.delete(commentId);
    await processCommentSafety(commentId);
  }, delayMs);

  pendingChecks.set(commentId, timeout);
}

// Check Ollama health
export async function checkOllamaHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/`, {
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// Get category display name
export function getCategoryName(code: string): string {
  return CATEGORY_NAMES[code] || code;
}

// Export category names for frontend use
export { CATEGORY_NAMES };
