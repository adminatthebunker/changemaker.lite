import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UserRole, UserStatus } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../middleware/error-handler';
import { recordLoginAttempt } from '../../utils/metrics';
import type { RegisterInput } from './auth.schemas';

interface TokenPayload {
  id: string;
  email: string;
  role: UserRole;
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export const authService = {
  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      recordLoginAttempt('failure');
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      recordLoginAttempt('failure');
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.status !== UserStatus.ACTIVE) {
      recordLoginAttempt('failure');
      throw new AppError(403, `Account is ${user.status.toLowerCase()}`, 'ACCOUNT_INACTIVE');
    }

    if (user.expiresAt && user.expiresAt < new Date()) {
      recordLoginAttempt('failure');
      throw new AppError(403, 'Account has expired', 'ACCOUNT_EXPIRED');
    }

    recordLoginAttempt('success');

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.generateTokenPair(user);
    const { password: _, ...userWithoutPassword } = user;

    return { user: userWithoutPassword, ...tokens };
  },

  async register(data: RegisterInput) {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new AppError(409, 'Email already registered', 'EMAIL_EXISTS');
    }

    const hashedPassword = await bcrypt.hash(data.password, 12);

    const user = await prisma.user.create({
      data: {
        email: data.email,
        password: hashedPassword,
        name: data.name,
        phone: data.phone,
        role: UserRole.USER, // Always USER for public registration
      },
    });

    const tokens = await this.generateTokenPair(user);
    const { password: _, ...userWithoutPassword } = user;

    return { user: userWithoutPassword, ...tokens };
  },

  async refreshTokens(refreshToken: string) {
    let payload: TokenPayload;
    try {
      payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as TokenPayload;
    } catch {
      throw new AppError(401, 'Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const stored = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    if (!stored) {
      throw new AppError(401, 'Refresh token not found', 'INVALID_REFRESH_TOKEN');
    }

    if (stored.expiresAt < new Date()) {
      await prisma.refreshToken.delete({ where: { id: stored.id } });
      throw new AppError(401, 'Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
    }

    // Rotate: delete old and create new atomically
    const tokens = await prisma.$transaction(async (tx) => {
      await tx.refreshToken.delete({ where: { id: stored.id } });

      // Generate new token pair
      const accessToken = this.generateAccessToken(stored.user);
      const refreshPayload: TokenPayload = {
        id: stored.user.id,
        email: stored.user.email,
        role: stored.user.role
      };
      const refreshToken = jwt.sign(refreshPayload, env.JWT_REFRESH_SECRET, {
        expiresIn: env.JWT_REFRESH_EXPIRY as SignOptions['expiresIn'],
      });

      const decoded = jwt.decode(refreshToken) as { exp: number };
      const expiresAt = new Date(decoded.exp * 1000);

      await tx.refreshToken.create({
        data: {
          token: refreshToken,
          userId: stored.user.id,
          expiresAt,
        },
      });

      return { accessToken, refreshToken };
    });

    const { password: _, ...userWithoutPassword } = stored.user;

    return { user: userWithoutPassword, ...tokens };
  },

  async logout(refreshToken: string) {
    await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
  },

  generateAccessToken(user: { id: string; email: string; role: UserRole }): string {
    const payload: TokenPayload = { id: user.id, email: user.email, role: user.role };
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRY as SignOptions['expiresIn'],
    });
  },

  async generateRefreshToken(user: { id: string; email: string; role: UserRole }): Promise<string> {
    const payload: TokenPayload = { id: user.id, email: user.email, role: user.role };
    const token = jwt.sign(payload, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRY as SignOptions['expiresIn'],
    });

    // Parse expiry to get a Date
    const decoded = jwt.decode(token) as { exp: number };
    const expiresAt = new Date(decoded.exp * 1000);

    await prisma.refreshToken.create({
      data: {
        token,
        userId: user.id,
        expiresAt,
      },
    });

    return token;
  },

  async generateTokenPair(user: { id: string; email: string; role: UserRole }): Promise<TokenPair> {
    const accessToken = this.generateAccessToken(user);
    const refreshToken = await this.generateRefreshToken(user);
    return { accessToken, refreshToken };
  },
};
