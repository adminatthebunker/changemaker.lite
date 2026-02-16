import { db, schema } from '../db/index.js';
import { eq, lt, and, isNull } from 'drizzle-orm';
import {
  generateSecureToken,
  EMAIL_VERIFICATION_EXPIRY_HOURS,
  PASSWORD_RESET_EXPIRY_HOURS,
} from './email.js';

// Create email verification token
export async function createEmailVerificationToken(userId: number): Promise<string> {
  // Delete any existing tokens for this user
  await db.delete(schema.emailVerificationTokens)
    .where(eq(schema.emailVerificationTokens.userId, userId));

  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_HOURS * 60 * 60 * 1000);

  await db.insert(schema.emailVerificationTokens).values({
    userId,
    token,
    expiresAt,
    createdAt: new Date(),
  });

  return token;
}

// Verify email verification token
export async function verifyEmailVerificationToken(
  token: string
): Promise<{ valid: boolean; userId?: number; error?: string }> {
  const record = await db.query.emailVerificationTokens.findFirst({
    where: eq(schema.emailVerificationTokens.token, token),
  });

  if (!record) {
    return { valid: false, error: 'Invalid verification token' };
  }

  if (record.expiresAt < new Date()) {
    // Clean up expired token
    await db.delete(schema.emailVerificationTokens)
      .where(eq(schema.emailVerificationTokens.id, record.id));
    return { valid: false, error: 'Verification token has expired' };
  }

  // Delete the token after successful verification
  await db.delete(schema.emailVerificationTokens)
    .where(eq(schema.emailVerificationTokens.id, record.id));

  return { valid: true, userId: record.userId };
}

// Create password reset token
export async function createPasswordResetToken(userId: number): Promise<string> {
  // Delete any existing unused tokens for this user
  await db.delete(schema.passwordResetTokens)
    .where(and(
      eq(schema.passwordResetTokens.userId, userId),
      isNull(schema.passwordResetTokens.usedAt)
    ));

  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_HOURS * 60 * 60 * 1000);

  await db.insert(schema.passwordResetTokens).values({
    userId,
    token,
    expiresAt,
    createdAt: new Date(),
  });

  return token;
}

// Verify password reset token
export async function verifyPasswordResetToken(
  token: string
): Promise<{ valid: boolean; userId?: number; error?: string }> {
  const record = await db.query.passwordResetTokens.findFirst({
    where: eq(schema.passwordResetTokens.token, token),
  });

  if (!record) {
    return { valid: false, error: 'Invalid reset token' };
  }

  if (record.usedAt) {
    return { valid: false, error: 'Reset token has already been used' };
  }

  if (record.expiresAt < new Date()) {
    return { valid: false, error: 'Reset token has expired' };
  }

  return { valid: true, userId: record.userId };
}

// Mark password reset token as used
export async function markPasswordResetTokenUsed(token: string): Promise<void> {
  await db.update(schema.passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(eq(schema.passwordResetTokens.token, token));
}

// Create email change token
export async function createEmailChangeToken(
  userId: number,
  newEmail: string
): Promise<string> {
  // Delete any existing tokens for this user
  await db.delete(schema.emailChangeTokens)
    .where(eq(schema.emailChangeTokens.userId, userId));

  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_HOURS * 60 * 60 * 1000);

  await db.insert(schema.emailChangeTokens).values({
    userId,
    newEmail,
    token,
    expiresAt,
    createdAt: new Date(),
  });

  return token;
}

// Verify email change token
export async function verifyEmailChangeToken(
  token: string
): Promise<{ valid: boolean; userId?: number; newEmail?: string; error?: string }> {
  const record = await db.query.emailChangeTokens.findFirst({
    where: eq(schema.emailChangeTokens.token, token),
  });

  if (!record) {
    return { valid: false, error: 'Invalid email change token' };
  }

  if (record.expiresAt < new Date()) {
    await db.delete(schema.emailChangeTokens)
      .where(eq(schema.emailChangeTokens.id, record.id));
    return { valid: false, error: 'Email change token has expired' };
  }

  // Delete the token after successful verification
  await db.delete(schema.emailChangeTokens)
    .where(eq(schema.emailChangeTokens.id, record.id));

  return { valid: true, userId: record.userId, newEmail: record.newEmail };
}

// Cleanup expired tokens (should be run periodically)
export async function cleanupExpiredTokens(): Promise<void> {
  const now = new Date();

  await Promise.all([
    db.delete(schema.emailVerificationTokens)
      .where(lt(schema.emailVerificationTokens.expiresAt, now)),
    db.delete(schema.passwordResetTokens)
      .where(lt(schema.passwordResetTokens.expiresAt, now)),
    db.delete(schema.emailChangeTokens)
      .where(lt(schema.emailChangeTokens.expiresAt, now)),
  ]);
}
