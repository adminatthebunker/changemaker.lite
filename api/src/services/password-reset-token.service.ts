import crypto from 'crypto';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';

export const passwordResetTokenService = {
  async createToken(userId: string): Promise<string> {
    // Delete any existing tokens for this user
    await prisma.passwordResetToken.deleteMany({ where: { userId } });

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordResetToken.create({
      data: { userId, token, expiresAt },
    });

    logger.info(`Password reset token created for user ${userId}`);
    return token;
  },

  async validateToken(token: string): Promise<{ valid: boolean; userId?: string; error?: string }> {
    const record = await prisma.passwordResetToken.findUnique({ where: { token } });

    if (!record) {
      return { valid: false, error: 'Invalid or expired reset token' };
    }

    if (record.expiresAt < new Date()) {
      await prisma.passwordResetToken.delete({ where: { id: record.id } });
      return { valid: false, error: 'Reset token has expired' };
    }

    if (record.usedAt) {
      return { valid: false, error: 'Reset token has already been used' };
    }

    return { valid: true, userId: record.userId };
  },

  async markTokenUsed(token: string): Promise<void> {
    await prisma.passwordResetToken.update({
      where: { token },
      data: { usedAt: new Date() },
    });
  },

  async cleanupExpiredTokens(): Promise<number> {
    const result = await prisma.passwordResetToken.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });

    if (result.count > 0) {
      logger.info(`Cleaned up ${result.count} expired password reset tokens`);
    }

    return result.count;
  },
};
