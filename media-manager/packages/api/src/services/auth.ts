import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { db, schema } from '../db/index.js';
import { eq, and, gt, or, isNull } from 'drizzle-orm';

// Validate JWT_SECRET at startup - require it to be set and sufficiently long
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('SECURITY ERROR: JWT_SECRET environment variable is required');
  process.exit(1);
}
if (JWT_SECRET.length < 32) {
  console.error('SECURITY ERROR: JWT_SECRET must be at least 32 characters long');
  process.exit(1);
}

const JWT_ACCESS_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '15m';
const JWT_REFRESH_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';
const SALT_ROUNDS = 12;

export interface JWTPayload {
  userId: number;
  username: string;
  role: 'admin' | 'user';
  status?: 'pending' | 'approved' | 'banned';
  sessionId?: string;
}

// Password validation for security requirements
export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (!password || password.length < 12) {
    return { valid: false, error: 'Password must be at least 12 characters' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one uppercase letter' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one lowercase letter' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must contain at least one number' };
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateAccessToken(payload: JWTPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_ACCESS_EXPIRY });
}

export function generateRefreshToken(payload: JWTPayload): string {
  return jwt.sign({ ...payload, type: 'refresh' }, JWT_SECRET, { expiresIn: JWT_REFRESH_EXPIRY });
}

export function verifyToken(token: string): JWTPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JWTPayload;
  } catch {
    return null;
  }
}

export async function createUser(
  username: string,
  email: string,
  password: string,
  linkedSessionId?: string
): Promise<{ success: boolean; error?: string; userId?: number }> {
  // Check existing
  const existing = await db.query.users.findFirst({
    where: or(
      eq(schema.users.email, email),
      eq(schema.users.username, username)
    ),
  });

  if (existing) {
    return { success: false, error: 'Username or email already exists' };
  }

  // Verify session exists before linking (foreign key constraint)
  let validLinkedSessionId: string | undefined = undefined;
  if (linkedSessionId) {
    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, linkedSessionId),
    });
    if (session) {
      validLinkedSessionId = linkedSessionId;
    }
  }

  const passwordHash = await hashPassword(password);

  const [user] = await db.insert(schema.users).values({
    username,
    email,
    passwordHash,
    linkedSessionId: validLinkedSessionId,
    status: 'pending',
    role: 'user',
    createdAt: new Date(),
  }).returning();

  return { success: true, userId: user.id };
}

// Check if SMTP is configured
export function isSmtpConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<{ success: boolean; user?: typeof schema.users.$inferSelect; error?: string; code?: string }> {
  const user = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
  });

  if (!user) {
    return { success: false, error: 'Invalid credentials' };
  }

  if (user.status === 'banned') {
    return { success: false, error: 'Account is banned' };
  }

  if (user.status === 'pending') {
    return { success: false, error: 'Account pending approval' };
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return {
      success: false,
      error: 'Email not verified. Please check your inbox.',
      code: 'EMAIL_NOT_VERIFIED'
    };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return { success: false, error: 'Invalid credentials' };
  }

  // Update last login
  await db.update(schema.users)
    .set({ lastLoginAt: new Date() })
    .where(eq(schema.users.id, user.id));

  return { success: true, user };
}

export async function isSessionBanned(sessionId: string): Promise<boolean> {
  const now = new Date();
  const ban = await db.query.sessionBans.findFirst({
    where: and(
      eq(schema.sessionBans.sessionId, sessionId),
      // Not expired or no expiry (permanent)
      or(
        isNull(schema.sessionBans.expiresAt),
        gt(schema.sessionBans.expiresAt, now)
      )
    ),
  });
  return !!ban;
}

export async function createInitialAdmin(): Promise<void> {
  const adminEmail = process.env.INITIAL_ADMIN_EMAIL;
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    return;
  }

  // Validate password meets security requirements
  const validation = validatePassword(adminPassword);
  if (!validation.valid) {
    console.error(`SECURITY ERROR: Initial admin password does not meet requirements: ${validation.error}`);
    process.exit(1);
  }

  try {
    // Check if any admin exists
    const existingAdmin = await db.query.users.findFirst({
      where: eq(schema.users.role, 'admin'),
    });

    if (existingAdmin) {
      return;
    }

    // Create initial admin
    const passwordHash = await hashPassword(adminPassword);

    await db.insert(schema.users).values({
      username: 'admin',
      email: adminEmail,
      passwordHash,
      role: 'admin',
      status: 'approved',
      emailVerified: true,
      createdAt: new Date(),
      approvedAt: new Date(),
    });

    console.log('Initial admin user created successfully');
  } catch (err) {
    // Tables may not exist yet - this is OK, user can run db:push
    console.log('Could not create initial admin (tables may not exist yet). Run db:push to create tables.');
  }
}
