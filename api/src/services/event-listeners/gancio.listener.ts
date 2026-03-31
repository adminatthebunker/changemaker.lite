/**
 * Gancio EventBus Listener
 *
 * Syncs shift events to the Gancio public event calendar.
 * This replaces the inline gancioClient calls in shifts.service.ts.
 *
 * Feature guard: GANCIO_SYNC_ENABLED=true (checked inside gancioClient)
 */

import { eventBus } from '../event-bus.service';
import { logger } from '../../utils/logger';

// Lazy-import to avoid circular dependency at module load
async function getGancioClient() {
  const { gancioClient } = await import('../gancio.client');
  return gancioClient;
}

export function registerGancioListener(): void {
  // Shift created → Create Gancio event
  eventBus.subscribe('shift.created', 'gancio:shift-created', async (payload) => {
    try {
      const gancio = await getGancioClient();
      if (!gancio.enabled) return;

      const eventId = await gancio.createEvent({
        title: payload.title,
        description: `Volunteer shift: ${payload.title}`,
        location: payload.cutName ?? 'TBD',
        date: new Date(payload.date),
        startTime: payload.startTime,
        endTime: payload.endTime,
        tags: ['volunteer', 'shift'],
      });

      // Store gancioEventId back on the shift
      if (eventId) {
        const { prisma } = await import('../../config/database');
        await prisma.shift.update({
          where: { id: payload.shiftId },
          data: { gancioEventId: eventId },
        });
      }
    } catch (err) {
      logger.debug('Gancio sync: shift create failed:', err);
    }
  });

  // Shift updated → Update Gancio event
  eventBus.subscribe('shift.updated', 'gancio:shift-updated', async (payload) => {
    try {
      const gancio = await getGancioClient();
      if (!gancio.enabled) return;

      const { prisma } = await import('../../config/database');
      const shift = await prisma.shift.findUnique({
        where: { id: payload.shiftId },
        select: { gancioEventId: true },
      });
      if (!shift?.gancioEventId) return;

      await gancio.updateEvent(shift.gancioEventId, {
        title: payload.title,
        description: `Volunteer shift: ${payload.title}`,
        location: payload.cutName ?? 'TBD',
        date: new Date(payload.date),
        startTime: payload.startTime,
        endTime: payload.endTime,
      });
    } catch (err) {
      logger.debug('Gancio sync: shift update failed:', err);
    }
  });

  // Shift deleted → Delete Gancio event
  eventBus.subscribe('shift.deleted', 'gancio:shift-deleted', async (payload) => {
    try {
      const gancio = await getGancioClient();
      if (!gancio.enabled) return;

      const { prisma } = await import('../../config/database');
      const shift = await prisma.shift.findUnique({
        where: { id: payload.shiftId },
        select: { gancioEventId: true },
      });
      if (!shift?.gancioEventId) return;

      await gancio.deleteEvent(shift.gancioEventId);
    } catch (err) {
      logger.debug('Gancio sync: shift delete failed:', err);
    }
  });
}
