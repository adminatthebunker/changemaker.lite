import { FastifyRequest, FastifyReply } from 'fastify';
import { verifyToken, isSessionBanned, isSmtpConfigured, JWTPayload } from '../services/auth.js';
import { db, schema } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { isGeoBlocked, isGeoBlockingEnabled } from '../services/geoBlocking.js';
import { lookupIP } from '../services/geoip.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: JWTPayload;
    deviceId?: string;
  }
}

// Extract and verify JWT from Authorization header
export async function authMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  const token = authHeader.substring(7);
  const payload = verifyToken(token);

  if (!payload) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  // Verify user still exists and is not banned
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
  });

  if (!user || user.status === 'banned') {
    return reply.status(401).send({ error: 'Account not available' });
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return reply.status(403).send({
      error: 'Email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  request.user = payload;
}

// Require admin role
export async function adminMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  // Try Authorization header first, then fall back to query param (for SSE connections)
  let token: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else {
    // SSE connections can't send headers, so accept token as query param
    const queryToken = (request.query as { token?: string }).token;
    if (queryToken) {
      token = queryToken;
    }
  }

  if (!token) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  const payload = verifyToken(token);

  if (!payload) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  // Verify user still exists and is admin
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
  });

  if (!user || user.status === 'banned') {
    return reply.status(401).send({ error: 'Account not available' });
  }

  if (user.role !== 'admin') {
    return reply.status(403).send({ error: 'Admin access required' });
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return reply.status(403).send({
      error: 'Email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  request.user = payload;
}

// Check session ban (for public routes that modify data)
export async function sessionBanMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const deviceId = request.headers['x-device-id'] as string;

  if (deviceId && await isSessionBanned(deviceId)) {
    return reply.status(403).send({ error: 'Session is banned' });
  }

  request.deviceId = deviceId;
}

// Optional auth - attach user if token present, but don't require it
export async function optionalAuthMiddleware(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    const payload = verifyToken(token);
    if (payload) {
      request.user = payload;
    }
  }

  request.deviceId = request.headers['x-device-id'] as string;
}

// Require approved user (for actions like commenting)
export async function approvedUserMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  // Try Authorization header first, then fall back to query param (for SSE connections)
  let token: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else {
    // SSE connections can't send headers, so accept token as query param
    const queryToken = (request.query as { token?: string }).token;
    if (queryToken) {
      token = queryToken;
    }
  }

  if (!token) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  const payload = verifyToken(token);

  if (!payload) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  // Verify user exists and is approved
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
  });

  if (!user) {
    return reply.status(401).send({ error: 'Account not found' });
  }

  if (user.status === 'banned') {
    return reply.status(403).send({ error: 'Account is banned' });
  }

  if (user.status !== 'approved') {
    return reply.status(403).send({ error: 'Account pending approval' });
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return reply.status(403).send({
      error: 'Email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  request.user = payload;
  request.deviceId = request.headers['x-device-id'] as string;
}

// Require trusted user (for upload functionality)
export async function trustedUserMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  // Try Authorization header first, then fall back to query param (for SSE connections)
  let token: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else {
    const queryToken = (request.query as { token?: string }).token;
    if (queryToken) {
      token = queryToken;
    }
  }

  if (!token) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  const payload = verifyToken(token);

  if (!payload) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  // Verify user exists, is approved, and is trusted
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
  });

  if (!user) {
    return reply.status(401).send({ error: 'Account not found' });
  }

  if (user.status === 'banned') {
    return reply.status(403).send({ error: 'Account is banned' });
  }

  if (user.status !== 'approved') {
    return reply.status(403).send({ error: 'Account pending approval' });
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return reply.status(403).send({
      error: 'Email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  // Check trusted status
  if (!user.isTrusted) {
    return reply.status(403).send({ error: 'Upload privileges required' });
  }

  request.user = payload;
  request.deviceId = request.headers['x-device-id'] as string;
}

// Require paid user (for content access)
// Admins bypass this check
export async function paidUserMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;

  // Try Authorization header first, then fall back to query param (for SSE connections)
  let token: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else {
    const queryToken = (request.query as { token?: string }).token;
    if (queryToken) {
      token = queryToken;
    }
  }

  if (!token) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  const payload = verifyToken(token);

  if (!payload) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  // Verify user exists and is approved
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
  });

  if (!user) {
    return reply.status(401).send({ error: 'Account not found' });
  }

  if (user.status === 'banned') {
    return reply.status(403).send({ error: 'Account is banned' });
  }

  if (user.status !== 'approved') {
    return reply.status(403).send({ error: 'Account pending approval' });
  }

  // Check email verification if SMTP is configured
  if (isSmtpConfigured() && !user.emailVerified) {
    return reply.status(403).send({
      error: 'Email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  // Admins bypass subscription check
  if (user.role === 'admin') {
    request.user = payload;
    request.deviceId = request.headers['x-device-id'] as string;
    return;
  }

  // Check subscription status
  const subscriptionStatus = user.subscriptionStatus || 'none';
  const validStatuses = ['active', 'grace_period', 'lifetime'];

  if (!validStatuses.includes(subscriptionStatus)) {
    return reply.status(403).send({
      error: 'Active subscription required',
      code: 'SUBSCRIPTION_REQUIRED',
      subscriptionStatus,
    });
  }

  request.user = payload;
  request.deviceId = request.headers['x-device-id'] as string;
}

// Geo-blocking middleware for public routes
export async function geoBlockingMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  // Skip localhost and private network IPs
  const ip = request.ip;
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' ||
      ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) {
    return;
  }

  // Skip if geo-blocking is disabled (fast path)
  if (!isGeoBlockingEnabled()) {
    return;
  }

  // Get geo from session if available, otherwise lookup from IP
  const deviceId = request.headers['x-device-id'] as string;
  let country: string | null = null;
  let region: string | null = null;
  let city: string | null = null;

  if (deviceId) {
    // Try to get cached geo from session
    const session = await db.query.sessions.findFirst({
      where: eq(schema.sessions.id, deviceId),
      columns: { country: true, region: true, city: true },
    });
    if (session) {
      country = session.country;
      region = session.region;
      city = session.city;
    }
  }

  // Fallback to IP lookup if no session geo
  if (!country) {
    const geo = lookupIP(request.ip);
    if (geo) {
      country = geo.country;
      region = geo.region;
      city = geo.city;
    }
  }

  const { blocked, reason } = await isGeoBlocked(country, region, city);

  if (blocked) {
    // HTTP 451: Unavailable For Legal Reasons (RFC 7725)
    return reply.status(451).send({
      error: 'Access restricted in your region',
      reason,
      code: 'GEO_BLOCKED',
    });
  }
}
