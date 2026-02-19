import { createHmac } from 'crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { rocketchatClient } from '../../services/rocketchat.client';

// Changemaker role → Rocket.Chat role mapping
const ROLE_MAP: Record<string, string[]> = {
  SUPER_ADMIN: ['admin'],
  INFLUENCE_ADMIN: ['moderator'],
  MAP_ADMIN: ['moderator'],
  USER: ['user'],
  TEMP: ['user'],
};

/**
 * Generate a deterministic password for a Rocket.Chat user.
 * Never exposed to users — only used for RC internal auth.
 */
function generateRCPassword(userId: string): string {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`rc:${userId}`)
    .digest('hex');
}

/**
 * Generate a safe username from email, with collision avoidance suffix.
 */
function generateUsername(email: string, suffix = 0): string {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return suffix > 0 ? `${base}${suffix}` : base;
}

class RocketChatService {
  /**
   * Get a Rocket.Chat auth token for the given Changemaker user.
   * Provisions / syncs the RC user as needed.
   */
  async getAuthToken(changemakerUserId: string): Promise<{
    authToken: string;
    rcUserId: string;
  }> {
    // 1. Look up Changemaker user
    const user = await prisma.user.findUnique({
      where: { id: changemakerUserId },
    });
    if (!user) throw new Error('User not found');

    // 2. Check for cached RC user ID in permissions JSON
    const permissions = (user.permissions as Record<string, unknown>) || {};
    let rcUserId = permissions._rcUserId as string | undefined;

    if (rcUserId) {
      // Sync roles on every access
      const rcRoles = ROLE_MAP[user.role] || ['user'];
      try {
        await rocketchatClient.updateUser(rcUserId, {
          name: user.name || user.email.split('@')[0],
          roles: rcRoles,
        });
      } catch (err) {
        logger.warn('RC role sync failed, continuing:', err);
      }
    } else {
      // 3. Find or create RC user
      let rcUser = await rocketchatClient.findUserByEmail(user.email);

      if (!rcUser) {
        // Generate unique username with collision handling
        let username = generateUsername(user.email);
        let suffix = 0;
        const maxAttempts = 5;
        while (suffix < maxAttempts) {
          try {
            rcUser = await rocketchatClient.createUser({
              email: user.email,
              name: user.name || user.email.split('@')[0],
              username,
              password: generateRCPassword(user.id),
              roles: ROLE_MAP[user.role] || ['user'],
            });
            break;
          } catch (err) {
            if (err instanceof Error && err.message.includes('already in use')) {
              suffix++;
              username = generateUsername(user.email, suffix);
            } else {
              throw err;
            }
          }
        }
        if (!rcUser) throw new Error('Failed to create RC user after retries');
      }

      rcUserId = rcUser._id;

      // 4. Cache RC user ID in permissions JSON (no migration needed)
      await prisma.user.update({
        where: { id: user.id },
        data: {
          permissions: { ...permissions, _rcUserId: rcUserId },
        },
      });
    }

    // 5. Generate login token
    const tokenData = await rocketchatClient.createUserToken(rcUserId);
    return {
      authToken: tokenData.authToken,
      rcUserId: tokenData.userId,
    };
  }

  /**
   * Setup default channels on first use
   */
  async ensureDefaultChannels(): Promise<void> {
    try {
      await rocketchatClient.ensureChannel('shifts', 'Shift coordination and updates');
      await rocketchatClient.ensureChannel('canvassing', 'Canvass activity and updates');
      await rocketchatClient.ensureChannel('campaigns', 'Campaign activity and responses');
      logger.info('RC default channels verified');
    } catch (err) {
      logger.warn('RC ensureDefaultChannels failed:', err);
    }
  }
}

export const rocketchatService = new RocketChatService();
