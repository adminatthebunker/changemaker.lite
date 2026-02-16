import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, lt } from 'drizzle-orm';
import {
  createUser,
  authenticateUser,
  generateAccessToken,
  generateRefreshToken,
  verifyToken,
  hashPassword,
  verifyPassword,
  isSmtpConfigured,
  validatePassword,
} from '../services/auth.js';
import { authMiddleware } from '../middleware/auth.js';
import { updateDayStreak, checkAndAwardAchievements } from '../services/achievements.js';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendEmailChangeVerification,
} from '../services/email.js';
import {
  createEmailVerificationToken,
  verifyEmailVerificationToken,
  createPasswordResetToken,
  verifyPasswordResetToken,
  markPasswordResetTokenUsed,
  createEmailChangeToken,
  verifyEmailChangeToken,
} from '../services/tokens.js';

// Email validation regex (RFC 5322 simplified)
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// Rate limiting - database-backed for persistence across restarts
// Falls back to in-memory if database table doesn't exist
const AUTH_RATE_LIMIT = 5; // Max attempts
const AUTH_RATE_WINDOW = 15 * 60 * 1000; // 15 minutes

// In-memory fallback for when database table doesn't exist
const inMemoryRateLimits = new Map<string, { count: number; resetAt: number }>();
let useInMemoryFallback = false;

async function checkRateLimit(key: string): Promise<boolean> {
  // Use in-memory fallback if database table is known to not exist
  if (useInMemoryFallback) {
    return checkRateLimitInMemory(key);
  }

  const now = new Date();
  const resetAt = new Date(now.getTime() + AUTH_RATE_WINDOW);

  try {
    // Check if there's an existing record
    const existing = await db.query.rateLimits.findFirst({
      where: eq(schema.rateLimits.key, key),
    });

    if (!existing || now > existing.resetAt) {
      // No record or expired - create/reset with count 1
      if (existing) {
        await db.update(schema.rateLimits)
          .set({ count: 1, resetAt })
          .where(eq(schema.rateLimits.key, key));
      } else {
        await db.insert(schema.rateLimits)
          .values({ key, count: 1, resetAt })
          .onConflictDoUpdate({
            target: schema.rateLimits.key,
            set: { count: 1, resetAt },
          });
      }
      return true;
    }

    if (existing.count >= AUTH_RATE_LIMIT) {
      return false;
    }

    // Increment count
    await db.update(schema.rateLimits)
      .set({ count: existing.count + 1 })
      .where(eq(schema.rateLimits.key, key));

    return true;
  } catch (err: unknown) {
    // If table doesn't exist, switch to in-memory fallback
    if (err && typeof err === 'object' && 'code' in err && err.code === '42P01') {
      console.warn('Rate limits table does not exist, using in-memory fallback. Run: npx drizzle-kit push');
      useInMemoryFallback = true;
      return checkRateLimitInMemory(key);
    }
    // For other errors, allow the request but log
    console.error('Rate limit check failed:', err);
    return true;
  }
}

function checkRateLimitInMemory(key: string): boolean {
  const now = Date.now();
  const record = inMemoryRateLimits.get(key);

  if (!record || now > record.resetAt) {
    inMemoryRateLimits.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW });
    return true;
  }

  if (record.count >= AUTH_RATE_LIMIT) {
    return false;
  }

  record.count++;
  return true;
}

// Clean up expired rate limit entries periodically
setInterval(async () => {
  // Clean in-memory entries
  const now = Date.now();
  for (const [key, record] of inMemoryRateLimits.entries()) {
    if (now > record.resetAt) {
      inMemoryRateLimits.delete(key);
    }
  }

  // Clean database entries (if table exists)
  if (!useInMemoryFallback) {
    try {
      await db.delete(schema.rateLimits)
        .where(lt(schema.rateLimits.resetAt, new Date()));
    } catch {
      // Ignore cleanup errors (table may not exist yet)
    }
  }
}, 60000); // Clean every minute

export async function authRoutes(fastify: FastifyInstance) {
  // Register new user
  fastify.post('/register', async (request, reply) => {
    const { username, email, password, deviceId } = request.body as {
      username: string;
      email: string;
      password: string;
      deviceId?: string;
    };

    // Rate limiting by IP
    const clientIp = request.ip || 'unknown';
    if (!(await checkRateLimit(`register:${clientIp}`))) {
      return reply.status(429).send({ error: 'Too many registration attempts. Please try again later.' });
    }

    // Validation
    if (!username || username.length < 3 || username.length > 30) {
      return reply.status(400).send({ error: 'Username must be 3-30 characters' });
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      return reply.status(400).send({ error: 'Username can only contain letters, numbers, underscores, and hyphens' });
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      return reply.status(400).send({ error: 'Valid email required' });
    }
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      return reply.status(400).send({ error: passwordValidation.error });
    }

    const result = await createUser(username, email, password, deviceId);

    if (!result.success) {
      return reply.status(400).send({ error: result.error });
    }

    // Send verification email if SMTP is configured
    if (isSmtpConfigured() && result.userId) {
      const token = await createEmailVerificationToken(result.userId);
      await sendVerificationEmail(email, username, token);
    }

    return {
      success: true,
      message: isSmtpConfigured()
        ? 'Registration successful. Please check your email to verify your account.'
        : 'Registration successful. Please wait for admin approval.',
      requiresEmailVerification: isSmtpConfigured(),
    };
  });

  // Login
  fastify.post('/login', async (request, reply) => {
    const { email, password, deviceId } = request.body as {
      email: string;
      password: string;
      deviceId?: string;
    };

    // Rate limiting by IP and email combination to prevent brute force
    const clientIp = request.ip || 'unknown';
    if (!(await checkRateLimit(`login:${clientIp}`)) || !(await checkRateLimit(`login:${email}`))) {
      return reply.status(429).send({ error: 'Too many login attempts. Please try again later.' });
    }

    const result = await authenticateUser(email, password);

    if (!result.success || !result.user) {
      const statusCode = result.code === 'EMAIL_NOT_VERIFIED' ? 403 : 401;
      return reply.status(statusCode).send({
        error: result.error,
        code: result.code,
      });
    }

    const payload = {
      userId: result.user.id,
      username: result.user.username,
      role: result.user.role as 'admin' | 'user',
      status: result.user.status as 'pending' | 'approved' | 'banned',
      sessionId: deviceId,
    };

    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    // Store refresh token
    await db.insert(schema.authTokens).values({
      userId: result.user.id,
      token: refreshToken,
      type: 'refresh',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      createdAt: new Date(),
    });

    // Link session to user if provided
    if (deviceId) {
      // Link user to session (in users table - for user lookup)
      if (!result.user.linkedSessionId) {
        await db.update(schema.users)
          .set({ linkedSessionId: deviceId })
          .where(eq(schema.users.id, result.user.id));
      }
      // Link session to user (in sessions table - for session analytics)
      await db.update(schema.sessions)
        .set({ userId: result.user.id })
        .where(eq(schema.sessions.id, deviceId));
    }

    // Update day streak and check for streak achievements
    try {
      await updateDayStreak(result.user.id);
      await checkAndAwardAchievements(result.user.id, 'login');
    } catch (err) {
      console.error('Failed to update day streak:', err);
    }

    return {
      accessToken,
      refreshToken,
      user: {
        id: result.user.id,
        username: result.user.username,
        email: result.user.email,
        role: result.user.role,
        status: result.user.status,
      },
    };
  });

  // Refresh token
  fastify.post('/refresh', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };

    if (!refreshToken) {
      return reply.status(400).send({ error: 'Refresh token required' });
    }

    const payload = verifyToken(refreshToken);
    if (!payload) {
      return reply.status(401).send({ error: 'Invalid refresh token' });
    }

    // Verify token exists in database
    const storedToken = await db.query.authTokens.findFirst({
      where: eq(schema.authTokens.token, refreshToken),
    });

    if (!storedToken) {
      return reply.status(401).send({ error: 'Token revoked' });
    }

    // Get fresh user data
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, payload.userId),
    });

    if (!user || user.status !== 'approved') {
      return reply.status(401).send({ error: 'Account not available' });
    }

    const newPayload = {
      userId: user.id,
      username: user.username,
      role: user.role as 'admin' | 'user',
      status: user.status as 'pending' | 'approved' | 'banned',
      sessionId: payload.sessionId,
    };

    const newAccessToken = generateAccessToken(newPayload);

    return { accessToken: newAccessToken };
  });

  // Logout
  fastify.post('/logout', { preHandler: authMiddleware }, async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };

    if (refreshToken) {
      await db.delete(schema.authTokens)
        .where(eq(schema.authTokens.token, refreshToken));
    }

    return { success: true };
  });

  // Get current user
  fastify.get('/me', { preHandler: authMiddleware }, async (request, reply) => {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, request.user!.userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      isTrusted: user.isTrusted || false,
    };
  });

  // Change password
  fastify.post('/change-password', { preHandler: authMiddleware }, async (request, reply) => {
    const { currentPassword, newPassword } = request.body as {
      currentPassword: string;
      newPassword: string;
    };

    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return reply.status(400).send({ error: passwordValidation.error });
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, request.user!.userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const valid = await verifyPassword(currentPassword, user.passwordHash);

    if (!valid) {
      return reply.status(401).send({ error: 'Current password is incorrect' });
    }

    const newHash = await hashPassword(newPassword);
    await db.update(schema.users)
      .set({ passwordHash: newHash })
      .where(eq(schema.users.id, user.id));

    // Revoke all existing refresh tokens for security
    await db.delete(schema.authTokens)
      .where(eq(schema.authTokens.userId, user.id));

    return { success: true };
  });

  // ============================================
  // Email Verification Endpoints
  // ============================================

  // Verify email with token
  fastify.post('/verify-email', async (request, reply) => {
    const { token } = request.body as { token: string };

    if (!token) {
      return reply.status(400).send({ error: 'Token required' });
    }

    const result = await verifyEmailVerificationToken(token);

    if (!result.valid) {
      return reply.status(400).send({ error: result.error });
    }

    // Check if auto-approve is enabled
    const autoApproveSetting = await db.query.appSettings.findFirst({
      where: eq(schema.appSettings.key, 'auto_approve_verified_users'),
    });
    const autoApprove = autoApproveSetting?.value === 'true';

    // Mark user as email verified, and auto-approve if setting is enabled
    const updateData: { emailVerified: boolean; status?: 'approved'; approvedAt?: Date } = {
      emailVerified: true,
    };

    if (autoApprove) {
      updateData.status = 'approved';
      updateData.approvedAt = new Date();
    }

    await db.update(schema.users)
      .set(updateData)
      .where(eq(schema.users.id, result.userId!));

    const message = autoApprove
      ? 'Email verified and account approved!'
      : 'Email verified successfully. Your account is pending admin approval.';

    return { success: true, message, autoApproved: autoApprove };
  });

  // Resend verification email
  fastify.post('/resend-verification', async (request, reply) => {
    const { email } = request.body as { email: string };

    if (!email) {
      return reply.status(400).send({ error: 'Email required' });
    }

    if (!isSmtpConfigured()) {
      return reply.status(503).send({ error: 'Email service not configured' });
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, email),
    });

    // Don't reveal if user exists
    if (!user) {
      return { success: true, message: 'If the email exists, a verification link has been sent.' };
    }

    if (user.emailVerified) {
      return reply.status(400).send({ error: 'Email already verified' });
    }

    const token = await createEmailVerificationToken(user.id);
    await sendVerificationEmail(user.email, user.username, token);

    return { success: true, message: 'Verification email sent' };
  });

  // ============================================
  // Password Reset Endpoints
  // ============================================

  // Request password reset
  fastify.post('/forgot-password', async (request, reply) => {
    const { email } = request.body as { email: string };

    if (!email) {
      return reply.status(400).send({ error: 'Email required' });
    }

    // Rate limiting to prevent abuse
    const clientIp = request.ip || 'unknown';
    if (!(await checkRateLimit(`forgot:${clientIp}`))) {
      return reply.status(429).send({ error: 'Too many password reset requests. Please try again later.' });
    }

    if (!isSmtpConfigured()) {
      return reply.status(503).send({ error: 'Email service not configured' });
    }

    const user = await db.query.users.findFirst({
      where: eq(schema.users.email, email),
    });

    // Always return success to prevent email enumeration
    if (!user) {
      return { success: true, message: 'If the email exists, a reset link has been sent.' };
    }

    const token = await createPasswordResetToken(user.id);
    await sendPasswordResetEmail(user.email, user.username, token);

    return { success: true, message: 'If the email exists, a reset link has been sent.' };
  });

  // Reset password with token
  fastify.post('/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body as {
      token: string;
      newPassword: string;
    };

    if (!token || !newPassword) {
      return reply.status(400).send({ error: 'Token and new password required' });
    }

    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return reply.status(400).send({ error: passwordValidation.error });
    }

    const result = await verifyPasswordResetToken(token);

    if (!result.valid) {
      return reply.status(400).send({ error: result.error });
    }

    // Update password
    const newHash = await hashPassword(newPassword);
    await db.update(schema.users)
      .set({ passwordHash: newHash })
      .where(eq(schema.users.id, result.userId!));

    // Mark token as used
    await markPasswordResetTokenUsed(token);

    // Revoke all existing refresh tokens for security
    await db.delete(schema.authTokens)
      .where(eq(schema.authTokens.userId, result.userId!));

    return { success: true, message: 'Password reset successfully' };
  });

  // ============================================
  // Email Change Endpoints
  // ============================================

  // Request email change
  fastify.post('/change-email', { preHandler: authMiddleware }, async (request, reply) => {
    const { newEmail, password } = request.body as {
      newEmail: string;
      password: string;
    };

    if (!newEmail || !EMAIL_REGEX.test(newEmail)) {
      return reply.status(400).send({ error: 'Valid email required' });
    }

    if (!isSmtpConfigured()) {
      return reply.status(503).send({ error: 'Email service not configured' });
    }

    // Get current user
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, request.user!.userId),
    });

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // Verify current password
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: 'Invalid password' });
    }

    // Check if new email is already in use
    const existingUser = await db.query.users.findFirst({
      where: eq(schema.users.email, newEmail),
    });

    if (existingUser) {
      return reply.status(400).send({ error: 'Email already in use' });
    }

    // Create email change token and send verification
    const token = await createEmailChangeToken(user.id, newEmail);
    await sendEmailChangeVerification(newEmail, user.username, token);

    return { success: true, message: 'Verification email sent to new address' };
  });

  // Verify email change
  fastify.post('/verify-email-change', async (request, reply) => {
    const { token } = request.body as { token: string };

    if (!token) {
      return reply.status(400).send({ error: 'Token required' });
    }

    const result = await verifyEmailChangeToken(token);

    if (!result.valid) {
      return reply.status(400).send({ error: result.error });
    }

    // Update email
    await db.update(schema.users)
      .set({ email: result.newEmail!, emailVerified: true })
      .where(eq(schema.users.id, result.userId!));

    return { success: true, message: 'Email changed successfully' };
  });
}
