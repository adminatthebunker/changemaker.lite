import { Prisma, CanvassSessionStatus, VisitOutcome, SignupStatus, UserRole } from '@prisma/client';
import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/error-handler';
import { logger } from '../../../utils/logger';
import { recordLocationQuery } from '../../../utils/metrics';
import { isPointInPolygon, parseGeoJsonPolygon } from '../../../utils/spatial';
import { calculateWalkingRoute } from './canvass-route.service';
import { recordCanvassVisit, setActiveCanvassSessions } from '../../../utils/metrics';
import type {
  RecordVisitInput,
  StartSessionInput,
  WalkingRouteInput,
  ListMyVisitsInput,
  AdminActivityInput,
  AdminVisitsInput,
  VolunteerUpdateLocationInput,
} from './canvass.schemas';

const LOCATION_SELECT = {
  id: true,
  latitude: true,
  longitude: true,
  address: true,
  unitNumber: true,
  firstName: true,
  lastName: true,
  supportLevel: true,
  sign: true,
  signSize: true,
  notes: true,
} as const;

type LocationForCanvass = Prisma.LocationGetPayload<{ select: typeof LOCATION_SELECT }>;

async function annotateLocationsWithVisits(
  locations: LocationForCanvass[],
  userId: string,
) {
  const locationIds = locations.map((l) => l.id);
  if (locationIds.length === 0) return [];

  const latestVisits = await prisma.canvassVisit.findMany({
    where: { locationId: { in: locationIds } },
    orderBy: { visitedAt: 'desc' },
    distinct: ['locationId'],
    select: {
      locationId: true,
      outcome: true,
      visitedAt: true,
      userId: true,
      user: { select: { name: true } },
    },
  });

  const visitMap = new Map(latestVisits.map((v) => [v.locationId, v]));

  return locations.map((loc) => {
    const visit = visitMap.get(loc.id);
    return {
      ...loc,
      latitude: Number(loc.latitude),
      longitude: Number(loc.longitude),
      lastVisit: visit
        ? {
            outcome: visit.outcome,
            visitedAt: visit.visitedAt,
            visitorName: visit.user?.name ?? null,
            isMyVisit: visit.userId === userId,
          }
        : null,
    };
  });
}

const ADMIN_LOCATION_FIELDS = ['firstName', 'lastName', 'address', 'unitNumber', 'email', 'phone'] as const;
const VOLUNTEER_LOCATION_FIELDS = ['supportLevel', 'sign', 'signSize', 'notes'] as const;

export const canvassService = {
  // ─── Volunteer Methods ─────────────────────────────────────────────

  async getMyAssignments(userId: string) {
    const signups = await prisma.shiftSignup.findMany({
      where: {
        userId,
        status: SignupStatus.CONFIRMED,
        shift: { cutId: { not: null } },
      },
      include: {
        shift: {
          include: {
            cut: { select: { id: true, name: true, completionPercentage: true, geojson: true } },
          },
        },
      },
      orderBy: { shift: { date: 'asc' } },
    });

    return signups
      .filter((s) => s.shift.cut)
      .map((s) => ({
        shiftId: s.shift.id,
        shiftTitle: s.shift.title,
        shiftDate: s.shift.date,
        startTime: s.shift.startTime,
        endTime: s.shift.endTime,
        location: s.shift.location,
        cutId: s.shift.cut!.id,
        cutName: s.shift.cut!.name,
        completionPercentage: s.shift.cut!.completionPercentage,
      }));
  },

  async getMyStats(userId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [totalVisits, todayVisits, byOutcome, sessions] = await Promise.all([
      prisma.canvassVisit.count({ where: { userId } }),
      prisma.canvassVisit.count({ where: { userId, visitedAt: { gte: today } } }),
      prisma.canvassVisit.groupBy({
        by: ['outcome'],
        where: { userId },
        _count: true,
      }),
      prisma.canvassSession.count({ where: { userId } }),
    ]);

    const outcomeMap: Record<string, number> = {};
    for (const row of byOutcome) {
      outcomeMap[row.outcome] = row._count;
    }

    return { totalVisits, todayVisits, byOutcome: outcomeMap, sessions };
  },

  async getMyVisits(userId: string, filters: ListMyVisitsInput) {
    const { page, limit } = filters;
    const skip = (page - 1) * limit;

    const [visits, total] = await Promise.all([
      prisma.canvassVisit.findMany({
        where: { userId },
        skip,
        take: limit,
        orderBy: { visitedAt: 'desc' },
        include: {
          location: { select: { id: true, address: true, unitNumber: true } },
        },
      }),
      prisma.canvassVisit.count({ where: { userId } }),
    ]);

    return {
      visits,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },

  async getActiveSession(userId: string) {
    return prisma.canvassSession.findFirst({
      where: { userId, status: CanvassSessionStatus.ACTIVE },
      include: {
        cut: { select: { id: true, name: true } },
        shift: { select: { id: true, title: true } },
      },
    });
  },

  async startSession(userId: string, data: StartSessionInput) {
    // Check for existing active session
    const existing = await prisma.canvassSession.findFirst({
      where: { userId, status: CanvassSessionStatus.ACTIVE },
    });
    if (existing) {
      throw new AppError(409, 'You already have an active canvass session', 'SESSION_ACTIVE');
    }

    // Verify cut exists
    const cut = await prisma.cut.findUnique({ where: { id: data.cutId } });
    if (!cut) {
      throw new AppError(404, 'Cut not found', 'CUT_NOT_FOUND');
    }

    const session = await prisma.canvassSession.create({
      data: {
        userId,
        cutId: data.cutId,
        shiftId: data.shiftId,
        startLatitude: data.startLatitude,
        startLongitude: data.startLongitude,
      },
      include: {
        cut: { select: { id: true, name: true } },
        shift: { select: { id: true, title: true } },
      },
    });

    return session;
  },

  async endSession(sessionId: string, userId: string) {
    const session = await prisma.canvassSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new AppError(404, 'Session not found', 'SESSION_NOT_FOUND');
    }
    if (session.userId !== userId) {
      throw new AppError(403, 'Not your session', 'FORBIDDEN');
    }
    if (session.status !== CanvassSessionStatus.ACTIVE) {
      throw new AppError(400, 'Session is not active', 'SESSION_NOT_ACTIVE');
    }

    const updated = await prisma.canvassSession.update({
      where: { id: sessionId },
      data: { status: CanvassSessionStatus.COMPLETED, endedAt: new Date() },
    });

    // Recalculate cut completion percentage
    await this.recalculateCutCompletion(session.cutId);

    return updated;
  },

  async getCutLocationsForCanvass(
    cutId: string,
    userId: string,
    bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  ) {
    const startTime = Date.now();
    const cut = await prisma.cut.findUnique({ where: { id: cutId } });
    if (!cut) {
      throw new AppError(404, 'Cut not found', 'CUT_NOT_FOUND');
    }

    const polygons = parseGeoJsonPolygon(cut.geojson);

    // Two-stage filtering: bounds first (fast DB query), then polygon (in-memory)
    const where: Prisma.LocationWhereInput = {
      latitude: { not: null },
      longitude: { not: null },
    };

    if (bounds) {
      where.latitude = { gte: bounds.minLat, lte: bounds.maxLat, not: null };
      where.longitude = { gte: bounds.minLng, lte: bounds.maxLng, not: null };
    }

    const allLocations = await prisma.location.findMany({
      where,
      select: LOCATION_SELECT,
      take: 5000, // Safety limit
    });

    const locationsInCut = allLocations.filter((loc) => {
      const lat = Number(loc.latitude);
      const lng = Number(loc.longitude);
      return polygons.some((poly) => isPointInPolygon(lat, lng, poly));
    });

    const result = await annotateLocationsWithVisits(locationsInCut, userId);

    const durationSeconds = (Date.now() - startTime) / 1000;
    recordLocationQuery('canvass_cut', !!bounds, result.length, durationSeconds);

    return result;
  },

  async getAllLocationsForCanvass(
    userId: string,
    bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  ) {
    const startTime = Date.now();
    const where: Prisma.LocationWhereInput = {
      latitude: { not: null },
      longitude: { not: null },
    };

    if (bounds) {
      where.latitude = { gte: bounds.minLat, lte: bounds.maxLat, not: null };
      where.longitude = { gte: bounds.minLng, lte: bounds.maxLng, not: null };
    }

    const allLocations = await prisma.location.findMany({
      where,
      select: LOCATION_SELECT,
      take: 5000, // Safety limit
    });

    const result = await annotateLocationsWithVisits(allLocations, userId);

    const durationSeconds = (Date.now() - startTime) / 1000;
    recordLocationQuery('canvass_all', !!bounds, result.length, durationSeconds);

    return result;
  },

  async updateLocationAsVolunteer(
    locationId: string,
    userId: string,
    role: UserRole,
    data: VolunteerUpdateLocationInput,
  ) {
    const existing = await prisma.location.findUnique({ where: { id: locationId } });
    if (!existing) {
      throw new AppError(404, 'Location not found', 'LOCATION_NOT_FOUND');
    }

    const isAdmin = role === UserRole.SUPER_ADMIN || role === UserRole.MAP_ADMIN;

    // Build update data, stripping admin-only fields for non-admins
    const updateData: Prisma.LocationUncheckedUpdateInput = {
      updatedByUserId: userId,
    };

    for (const field of VOLUNTEER_LOCATION_FIELDS) {
      if (data[field] !== undefined) {
        (updateData as Record<string, unknown>)[field] = data[field];
      }
    }

    if (isAdmin) {
      for (const field of ADMIN_LOCATION_FIELDS) {
        if (data[field] !== undefined) {
          (updateData as Record<string, unknown>)[field] = data[field];
        }
      }
    }

    return prisma.location.update({ where: { id: locationId }, data: updateData });
  },

  async getWalkingRoute(cutId: string, userId: string, filters: WalkingRouteInput) {
    const locations = await this.getCutLocationsForCanvass(cutId, userId);

    let filtered = locations;
    if (filters.excludeVisited) {
      filtered = locations.filter((l) => !l.lastVisit);
    }

    const routeLocations = filtered.map((l) => ({
      id: l.id,
      latitude: l.latitude,
      longitude: l.longitude,
    }));

    const cut = await prisma.cut.findUnique({
      where: { id: cutId },
      select: { geojson: true },
    });

    return calculateWalkingRoute(
      routeLocations,
      filters.startLatitude,
      filters.startLongitude,
      cut?.geojson,
    );
  },

  async recordVisit(userId: string, data: RecordVisitInput) {
    // Verify location exists
    const location = await prisma.location.findUnique({ where: { id: data.locationId } });
    if (!location) {
      throw new AppError(404, 'Location not found', 'LOCATION_NOT_FOUND');
    }

    // Create visit record
    const visit = await prisma.canvassVisit.create({
      data: {
        locationId: data.locationId,
        userId,
        shiftId: data.shiftId,
        sessionId: data.sessionId,
        outcome: data.outcome,
        supportLevel: data.supportLevel,
        signRequested: data.signRequested ?? false,
        signSize: data.signSize,
        notes: data.notes,
        durationSeconds: data.durationSeconds,
      },
      include: {
        location: { select: { id: true, address: true, unitNumber: true } },
      },
    });

    // If SPOKE_WITH and updateLocation, push data to the location record
    if (data.outcome === VisitOutcome.SPOKE_WITH && data.updateLocation) {
      const updateData: Prisma.LocationUncheckedUpdateInput = {
        updatedByUserId: userId,
      };

      if (data.supportLevel) updateData.supportLevel = data.supportLevel;
      if (data.signRequested !== undefined) updateData.sign = data.signRequested;
      if (data.signSize) updateData.signSize = data.signSize;
      if (data.notes) {
        const timestamp = new Date().toISOString().split('T')[0];
        const prefix = `[${timestamp}] ${data.notes}`;
        updateData.notes = location.notes ? `${prefix}\n${location.notes}` : prefix;
      }

      await prisma.location.update({
        where: { id: data.locationId },
        data: updateData,
      });
    }

    recordCanvassVisit(data.outcome);

    return visit;
  },

  // ─── Admin Methods ─────────────────────────────────────────────────

  async getAdminStats() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [totalVisits, todayVisits, activeSessions, activeVolunteers, cuts] = await Promise.all([
      prisma.canvassVisit.count(),
      prisma.canvassVisit.count({ where: { visitedAt: { gte: today } } }),
      prisma.canvassSession.count({ where: { status: CanvassSessionStatus.ACTIVE } }),
      prisma.canvassVisit.findMany({
        where: { visitedAt: { gte: today } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      prisma.cut.findMany({
        select: { id: true, name: true, completionPercentage: true },
      }),
    ]);

    setActiveCanvassSessions(activeSessions);

    const avgCompletion = cuts.length > 0
      ? Math.round(cuts.reduce((sum, c) => sum + c.completionPercentage, 0) / cuts.length)
      : 0;

    return {
      totalVisits,
      todayVisits,
      activeSessions,
      activeVolunteers: activeVolunteers.length,
      overallCompletion: avgCompletion,
    };
  },

  async getCutStats(cutId: string) {
    const cut = await prisma.cut.findUnique({ where: { id: cutId } });
    if (!cut) throw new AppError(404, 'Cut not found', 'CUT_NOT_FOUND');

    const polygons = parseGeoJsonPolygon(cut.geojson);

    const allLocations = await prisma.location.findMany({
      where: { latitude: { not: null }, longitude: { not: null } },
      select: { id: true, latitude: true, longitude: true },
    });

    const locationIds = allLocations
      .filter((l) => polygons.some((p) => isPointInPolygon(Number(l.latitude), Number(l.longitude), p)))
      .map((l) => l.id);

    const [totalLocations, visitedLocations, totalVisits, byOutcome] = await Promise.all([
      Promise.resolve(locationIds.length),
      prisma.canvassVisit.findMany({
        where: { locationId: { in: locationIds } },
        distinct: ['locationId'],
        select: { locationId: true },
      }),
      prisma.canvassVisit.count({ where: { locationId: { in: locationIds } } }),
      prisma.canvassVisit.groupBy({
        by: ['outcome'],
        where: { locationId: { in: locationIds } },
        _count: true,
      }),
    ]);

    const outcomeMap: Record<string, number> = {};
    for (const row of byOutcome) {
      outcomeMap[row.outcome] = row._count;
    }

    return {
      cutId,
      cutName: cut.name,
      totalLocations,
      visitedLocations: visitedLocations.length,
      completionPercentage: cut.completionPercentage,
      totalVisits,
      byOutcome: outcomeMap,
    };
  },

  async getAdminActivity(filters: AdminActivityInput) {
    const { page, limit, cutId, userId, outcome } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.CanvassVisitWhereInput = {};
    if (userId) where.userId = userId;
    if (outcome) where.outcome = outcome;

    // If filtering by cut, we need to find locations in that cut
    if (cutId) {
      const cut = await prisma.cut.findUnique({ where: { id: cutId } });
      if (cut) {
        const polygons = parseGeoJsonPolygon(cut.geojson);
        const allLocations = await prisma.location.findMany({
          where: { latitude: { not: null }, longitude: { not: null } },
          select: { id: true, latitude: true, longitude: true },
        });
        const locationIds = allLocations
          .filter((l) => polygons.some((p) => isPointInPolygon(Number(l.latitude), Number(l.longitude), p)))
          .map((l) => l.id);
        where.locationId = { in: locationIds };
      }
    }

    const [visits, total] = await Promise.all([
      prisma.canvassVisit.findMany({
        where,
        skip,
        take: limit,
        orderBy: { visitedAt: 'desc' },
        include: {
          location: { select: { id: true, address: true, unitNumber: true } },
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.canvassVisit.count({ where }),
    ]);

    return {
      visits,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },

  async getVolunteers() {
    const volunteers = await prisma.canvassVisit.groupBy({
      by: ['userId'],
      _count: true,
      _max: { visitedAt: true },
    });

    const userIds = volunteers.map((v) => v.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, email: true },
    });

    const userMap = new Map(users.map((u) => [u.id, u]));

    const sessions = await prisma.canvassSession.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds } },
      _count: true,
    });
    const sessionMap = new Map(sessions.map((s) => [s.userId, s._count]));

    return volunteers.map((v) => ({
      userId: v.userId,
      name: userMap.get(v.userId)?.name ?? null,
      email: userMap.get(v.userId)?.email ?? '',
      totalVisits: v._count,
      sessions: sessionMap.get(v.userId) ?? 0,
      lastActive: v._max.visitedAt,
    }));
  },

  async getVolunteerStats(userId: string) {
    return this.getMyStats(userId);
  },

  async getAdminVisits(filters: AdminVisitsInput) {
    const { page, limit, cutId, userId, shiftId, outcome, sortBy, sortOrder } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.CanvassVisitWhereInput = {};
    if (userId) where.userId = userId;
    if (shiftId) where.shiftId = shiftId;
    if (outcome) where.outcome = outcome;

    if (cutId) {
      const cut = await prisma.cut.findUnique({ where: { id: cutId } });
      if (cut) {
        const polygons = parseGeoJsonPolygon(cut.geojson);
        const allLocations = await prisma.location.findMany({
          where: { latitude: { not: null }, longitude: { not: null } },
          select: { id: true, latitude: true, longitude: true },
        });
        const locationIds = allLocations
          .filter((l) => polygons.some((p) => isPointInPolygon(Number(l.latitude), Number(l.longitude), p)))
          .map((l) => l.id);
        where.locationId = { in: locationIds };
      }
    }

    const [visits, total] = await Promise.all([
      prisma.canvassVisit.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          location: { select: { id: true, address: true, unitNumber: true } },
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.canvassVisit.count({ where }),
    ]);

    return {
      visits,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },

  // ─── Helpers ───────────────────────────────────────────────────────

  async recalculateCutCompletion(cutId: string) {
    const cut = await prisma.cut.findUnique({ where: { id: cutId } });
    if (!cut) return;

    const polygons = parseGeoJsonPolygon(cut.geojson);

    const allLocations = await prisma.location.findMany({
      where: { latitude: { not: null }, longitude: { not: null } },
      select: { id: true, latitude: true, longitude: true },
    });

    const locationIds = allLocations
      .filter((l) => polygons.some((p) => isPointInPolygon(Number(l.latitude), Number(l.longitude), p)))
      .map((l) => l.id);

    if (locationIds.length === 0) return;

    const visitedLocations = await prisma.canvassVisit.findMany({
      where: { locationId: { in: locationIds } },
      distinct: ['locationId'],
      select: { locationId: true },
    });

    const pct = Math.round((visitedLocations.length / locationIds.length) * 100);

    await prisma.cut.update({
      where: { id: cutId },
      data: {
        completionPercentage: pct,
        lastCanvassed: new Date(),
      },
    });
  },

  async closeAbandonedSessions() {
    const cutoff = new Date(Date.now() - 12 * 60 * 60 * 1000); // 12 hours ago
    const result = await prisma.canvassSession.updateMany({
      where: {
        status: CanvassSessionStatus.ACTIVE,
        startedAt: { lt: cutoff },
      },
      data: {
        status: CanvassSessionStatus.ABANDONED,
        endedAt: new Date(),
      },
    });

    if (result.count > 0) {
      logger.info(`Closed ${result.count} abandoned canvass sessions`);
    }

    return result.count;
  },
};
