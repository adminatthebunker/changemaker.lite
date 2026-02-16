import bcrypt from 'bcryptjs';
import { Prisma, ShiftStatus, SignupStatus, SignupSource } from '@prisma/client';
import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/error-handler';
import { emailService } from '../../../services/email.service';
import { siteSettingsService } from '../../settings/settings.service';
import { env } from '../../../config/env';
import { logger } from '../../../utils/logger';
import { recordShiftSignup } from '../../../utils/metrics';
import type {
  CreateShiftInput,
  UpdateShiftInput,
  ListShiftsInput,
  AddSignupInput,
  PublicSignupInput,
} from './shifts.schemas';

const adjectives = ['Blue', 'Red', 'Green', 'Swift', 'Bright', 'Bold', 'Calm', 'Fair'];
const nouns = ['Eagle', 'River', 'Mountain', 'Star', 'Forest', 'Lake', 'Wolf', 'Hawk'];

function generateReadablePassword(): string {
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 90) + 10;
  return `${adj}${noun}${num}`;
}

export const shiftsService = {
  async findAll(filters: ListShiftsInput) {
    const { page, limit, search, status, upcoming, sortBy, sortOrder } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.ShiftWhereInput = {};

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { location: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) where.status = status;

    if (upcoming) {
      where.date = { gte: new Date() };
    }

    const orderBy: Prisma.ShiftOrderByWithRelationInput =
      sortBy === 'title'
        ? { title: sortOrder }
        : sortBy === 'createdAt'
          ? { createdAt: sortOrder }
          : { date: sortOrder };

    const [shifts, total] = await Promise.all([
      prisma.shift.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          cut: { select: { id: true, name: true } },
          _count: {
            select: {
              signups: { where: { status: SignupStatus.CONFIRMED } },
            },
          },
        },
      }),
      prisma.shift.count({ where }),
    ]);

    return {
      shifts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async findById(id: string) {
    const shift = await prisma.shift.findUnique({
      where: { id },
      include: {
        cut: { select: { id: true, name: true } },
        signups: {
          where: { status: SignupStatus.CONFIRMED },
          include: { user: { select: { id: true, email: true, name: true, phone: true } } },
          orderBy: { signupDate: 'desc' },
        },
        _count: {
          select: {
            signups: { where: { status: SignupStatus.CONFIRMED } },
          },
        },
      },
    });

    if (!shift) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    return shift;
  },

  async create(data: CreateShiftInput, userId: string) {
    const shift = await prisma.shift.create({
      data: {
        title: data.title,
        description: data.description,
        date: new Date(data.date),
        startTime: data.startTime,
        endTime: data.endTime,
        location: data.location,
        maxVolunteers: data.maxVolunteers,
        isPublic: data.isPublic,
        cutId: data.cutId,
        createdBy: userId,
      },
    });

    return shift;
  },

  async update(id: string, data: UpdateShiftInput) {
    const existing = await prisma.shift.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    const updateData: Prisma.ShiftUncheckedUpdateInput = { ...data };

    if (data.date) {
      updateData.date = new Date(data.date);
    }

    // Auto-update status when capacity changes
    if (data.maxVolunteers !== undefined) {
      if (existing.currentVolunteers >= data.maxVolunteers && existing.status === ShiftStatus.OPEN) {
        updateData.status = ShiftStatus.FULL;
      } else if (existing.currentVolunteers < data.maxVolunteers && existing.status === ShiftStatus.FULL) {
        updateData.status = ShiftStatus.OPEN;
      }
    }

    const shift = await prisma.shift.update({
      where: { id },
      data: updateData,
    });

    return shift;
  },

  async delete(id: string) {
    const existing = await prisma.shift.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    await prisma.shift.delete({ where: { id } });
  },

  async getStats() {
    const [total, open, full, cancelled, upcoming, totalSignups] = await Promise.all([
      prisma.shift.count(),
      prisma.shift.count({ where: { status: ShiftStatus.OPEN } }),
      prisma.shift.count({ where: { status: ShiftStatus.FULL } }),
      prisma.shift.count({ where: { status: ShiftStatus.CANCELLED } }),
      prisma.shift.count({ where: { date: { gte: new Date() }, status: { not: ShiftStatus.CANCELLED } } }),
      prisma.shiftSignup.count({ where: { status: SignupStatus.CONFIRMED } }),
    ]);

    return { total, open, full, cancelled, upcoming, totalSignups };
  },

  async getSignups(shiftId: string) {
    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    return prisma.shiftSignup.findMany({
      where: { shiftId },
      include: { user: { select: { id: true, email: true, name: true, phone: true } } },
      orderBy: { signupDate: 'desc' },
    });
  },

  async addSignup(shiftId: string, data: AddSignupInput) {
    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    if (shift.currentVolunteers >= shift.maxVolunteers) {
      throw new AppError(400, 'Shift is full', 'SHIFT_FULL');
    }

    // Check unique constraint
    const existing = await prisma.shiftSignup.findUnique({
      where: { shiftId_userEmail: { shiftId, userEmail: data.userEmail } },
    });
    if (existing) {
      if (existing.status === SignupStatus.CANCELLED) {
        // Re-activate cancelled signup
        const [signup] = await prisma.$transaction([
          prisma.shiftSignup.update({
            where: { id: existing.id },
            data: { status: SignupStatus.CONFIRMED, signupSource: SignupSource.ADMIN },
          }),
          prisma.shift.update({
            where: { id: shiftId },
            data: {
              currentVolunteers: { increment: 1 },
              status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
            },
          }),
        ]);
        return signup;
      }
      throw new AppError(409, 'Volunteer already signed up', 'DUPLICATE_SIGNUP');
    }

    // Look up user
    const user = await prisma.user.findUnique({ where: { email: data.userEmail } });

    const [signup] = await prisma.$transaction([
      prisma.shiftSignup.create({
        data: {
          shiftId,
          shiftTitle: shift.title,
          userId: user?.id,
          userEmail: data.userEmail,
          userName: data.userName || user?.name,
          signupSource: SignupSource.ADMIN,
        },
      }),
      prisma.shift.update({
        where: { id: shiftId },
        data: {
          currentVolunteers: { increment: 1 },
          status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
        },
      }),
    ]);

    return signup;
  },

  async removeSignup(signupId: string) {
    const signup = await prisma.shiftSignup.findUnique({ where: { id: signupId } });
    if (!signup) {
      throw new AppError(404, 'Signup not found', 'SIGNUP_NOT_FOUND');
    }

    if (signup.status === SignupStatus.CANCELLED) {
      throw new AppError(400, 'Signup already cancelled', 'ALREADY_CANCELLED');
    }

    await prisma.$transaction([
      prisma.shiftSignup.update({
        where: { id: signupId },
        data: { status: SignupStatus.CANCELLED },
      }),
      prisma.shift.update({
        where: { id: signup.shiftId },
        data: {
          currentVolunteers: { decrement: 1 },
          status: ShiftStatus.OPEN,
        },
      }),
    ]);
  },

  async publicSignup(shiftId: string, data: PublicSignupInput) {
    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    if (!shift.isPublic) {
      throw new AppError(403, 'This shift is not open for public signup', 'NOT_PUBLIC');
    }

    if (shift.status !== ShiftStatus.OPEN) {
      throw new AppError(400, 'This shift is not accepting signups', 'NOT_OPEN');
    }

    if (shift.date < new Date(new Date().toISOString().split('T')[0])) {
      throw new AppError(400, 'This shift has already passed', 'SHIFT_PAST');
    }

    if (shift.currentVolunteers >= shift.maxVolunteers) {
      throw new AppError(400, 'Shift is full', 'SHIFT_FULL');
    }

    // Check unique constraint
    const existingSignup = await prisma.shiftSignup.findUnique({
      where: { shiftId_userEmail: { shiftId, userEmail: data.email } },
    });

    if (existingSignup && existingSignup.status === SignupStatus.CONFIRMED) {
      throw new AppError(409, 'You are already signed up for this shift', 'DUPLICATE_SIGNUP');
    }

    // Look up existing user
    let user = await prisma.user.findUnique({ where: { email: data.email } });
    let isNewUser = false;
    let tempPassword: string | undefined;

    if (!user) {
      // Create temp user
      tempPassword = generateReadablePassword();
      const hashedPassword = await bcrypt.hash(tempPassword, 12);

      const shiftDate = new Date(shift.date);
      shiftDate.setDate(shiftDate.getDate() + 1);

      user = await prisma.user.create({
        data: {
          email: data.email,
          password: hashedPassword,
          name: data.name,
          phone: data.phone,
          role: 'TEMP',
          createdVia: 'PUBLIC_SHIFT_SIGNUP',
          expiresAt: shiftDate,
        },
      });
      isNewUser = true;
    }

    // Create signup (or re-activate cancelled one)
    let signup;
    if (existingSignup && existingSignup.status === SignupStatus.CANCELLED) {
      [signup] = await prisma.$transaction([
        prisma.shiftSignup.update({
          where: { id: existingSignup.id },
          data: {
            status: SignupStatus.CONFIRMED,
            signupSource: user ? SignupSource.AUTHENTICATED : SignupSource.PUBLIC,
            userName: data.name,
            userPhone: data.phone,
            userId: user.id,
          },
        }),
        prisma.shift.update({
          where: { id: shiftId },
          data: {
            currentVolunteers: { increment: 1 },
            status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
          },
        }),
      ]);
    } else {
      [signup] = await prisma.$transaction([
        prisma.shiftSignup.create({
          data: {
            shiftId,
            shiftTitle: shift.title,
            userId: user.id,
            userEmail: data.email,
            userName: data.name,
            userPhone: data.phone,
            signupSource: isNewUser ? SignupSource.PUBLIC : SignupSource.AUTHENTICATED,
          },
        }),
        prisma.shift.update({
          where: { id: shiftId },
          data: {
            currentVolunteers: { increment: 1 },
            status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
          },
        }),
      ]);
    }

    // Send confirmation email
    try {
      const shiftDate = new Date(shift.date);
      const dateStr = shiftDate.toLocaleDateString('en-CA', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

      const htmlTemplate = emailService.loadTemplate('shift-signup-confirmation', 'html');
      const txtTemplate = emailService.loadTemplate('shift-signup-confirmation', 'txt');
      let orgName = 'Changemaker Lite';
      try { orgName = (await siteSettingsService.get()).organizationName || orgName; } catch { /* use default */ }

      const vars: Record<string, string> = {
        USER_NAME: data.name,
        USER_EMAIL: data.email,
        SHIFT_TITLE: shift.title,
        SHIFT_DATE: dateStr,
        SHIFT_TIME: `${shift.startTime} — ${shift.endTime}`,
        SHIFT_LOCATION: shift.location || 'TBD',
        IS_NEW_USER: isNewUser ? 'true' : '',
        TEMP_PASSWORD: tempPassword || '',
        LOGIN_URL: `${env.CORS_ORIGINS.split(',')[0].trim()}/login`,
        ORGANIZATION_NAME: orgName,
      };

      const html = emailService.processTemplate(htmlTemplate, vars);
      const text = emailService.processTemplate(txtTemplate, vars);

      await emailService.sendEmail({
        to: data.email,
        subject: `Signup Confirmed — ${shift.title}`,
        html,
        text,
      });
    } catch (err) {
      logger.error('Failed to send shift signup confirmation email:', err);
    }

    recordShiftSignup();

    return { signup, isNewUser };
  },

  async cancelPublicSignup(shiftId: string, userEmail: string) {
    const signup = await prisma.shiftSignup.findUnique({
      where: { shiftId_userEmail: { shiftId, userEmail } },
    });

    if (!signup) {
      throw new AppError(404, 'Signup not found', 'SIGNUP_NOT_FOUND');
    }

    if (signup.status === SignupStatus.CANCELLED) {
      throw new AppError(400, 'Signup already cancelled', 'ALREADY_CANCELLED');
    }

    await prisma.$transaction([
      prisma.shiftSignup.update({
        where: { id: signup.id },
        data: { status: SignupStatus.CANCELLED },
      }),
      prisma.shift.update({
        where: { id: shiftId },
        data: {
          currentVolunteers: { decrement: 1 },
          status: ShiftStatus.OPEN,
        },
      }),
    ]);
  },

  async getUpcomingForVolunteer(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const shifts = await prisma.shift.findMany({
      where: {
        isPublic: true,
        status: { not: ShiftStatus.CANCELLED },
        date: { gte: new Date(new Date().toISOString().split('T')[0]) },
      },
      select: {
        id: true,
        title: true,
        description: true,
        date: true,
        startTime: true,
        endTime: true,
        location: true,
        maxVolunteers: true,
        currentVolunteers: true,
        status: true,
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    // Check signup status for each shift
    const signups = await prisma.shiftSignup.findMany({
      where: {
        userEmail: user.email,
        shiftId: { in: shifts.map((s) => s.id) },
        status: SignupStatus.CONFIRMED,
      },
      select: { shiftId: true },
    });

    const signedUpSet = new Set(signups.map((s) => s.shiftId));

    return shifts.map((s) => ({
      ...s,
      isSignedUp: signedUpSet.has(s.id),
    }));
  },

  async volunteerSignup(shiftId: string, userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, phone: true },
    });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    if (!shift.isPublic) throw new AppError(403, 'This shift is not open for signup', 'NOT_PUBLIC');
    if (shift.status === ShiftStatus.CANCELLED) throw new AppError(400, 'This shift is cancelled', 'SHIFT_CANCELLED');
    if (shift.date < new Date(new Date().toISOString().split('T')[0])) throw new AppError(400, 'This shift has already passed', 'SHIFT_PAST');
    if (shift.currentVolunteers >= shift.maxVolunteers) throw new AppError(400, 'Shift is full', 'SHIFT_FULL');

    const existing = await prisma.shiftSignup.findUnique({
      where: { shiftId_userEmail: { shiftId, userEmail: user.email } },
    });

    if (existing && existing.status === SignupStatus.CONFIRMED) {
      throw new AppError(409, 'Already signed up for this shift', 'DUPLICATE_SIGNUP');
    }

    let signup;
    if (existing && existing.status === SignupStatus.CANCELLED) {
      [signup] = await prisma.$transaction([
        prisma.shiftSignup.update({
          where: { id: existing.id },
          data: { status: SignupStatus.CONFIRMED, signupSource: SignupSource.AUTHENTICATED },
        }),
        prisma.shift.update({
          where: { id: shiftId },
          data: {
            currentVolunteers: { increment: 1 },
            status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
          },
        }),
      ]);
    } else {
      [signup] = await prisma.$transaction([
        prisma.shiftSignup.create({
          data: {
            shiftId,
            shiftTitle: shift.title,
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            userPhone: user.phone,
            signupSource: SignupSource.AUTHENTICATED,
          },
        }),
        prisma.shift.update({
          where: { id: shiftId },
          data: {
            currentVolunteers: { increment: 1 },
            status: shift.currentVolunteers + 1 >= shift.maxVolunteers ? ShiftStatus.FULL : undefined,
          },
        }),
      ]);
    }

    // Send confirmation email
    try {
      const shiftDate = new Date(shift.date);
      const dateStr = shiftDate.toLocaleDateString('en-CA', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      });
      const htmlTemplate = emailService.loadTemplate('shift-signup-confirmation', 'html');
      const txtTemplate = emailService.loadTemplate('shift-signup-confirmation', 'txt');
      let orgName = 'Changemaker Lite';
      try { orgName = (await siteSettingsService.get()).organizationName || orgName; } catch { /* default */ }

      const vars: Record<string, string> = {
        USER_NAME: user.name || user.email,
        USER_EMAIL: user.email,
        SHIFT_TITLE: shift.title,
        SHIFT_DATE: dateStr,
        SHIFT_TIME: `${shift.startTime} — ${shift.endTime}`,
        SHIFT_LOCATION: shift.location || 'TBD',
        IS_NEW_USER: '',
        TEMP_PASSWORD: '',
        LOGIN_URL: `${env.CORS_ORIGINS.split(',')[0].trim()}/login`,
        ORGANIZATION_NAME: orgName,
      };

      const html = emailService.processTemplate(htmlTemplate, vars);
      const text = emailService.processTemplate(txtTemplate, vars);

      await emailService.sendEmail({
        to: user.email,
        subject: `Signup Confirmed — ${shift.title}`,
        html,
        text,
      });
    } catch (err) {
      logger.error('Failed to send volunteer shift signup confirmation email:', err);
    }

    return signup;
  },

  async cancelVolunteerSignup(shiftId: string, userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const signup = await prisma.shiftSignup.findUnique({
      where: { shiftId_userEmail: { shiftId, userEmail: user.email } },
    });

    if (!signup) throw new AppError(404, 'Signup not found', 'SIGNUP_NOT_FOUND');
    if (signup.status === SignupStatus.CANCELLED) throw new AppError(400, 'Already cancelled', 'ALREADY_CANCELLED');

    await prisma.$transaction([
      prisma.shiftSignup.update({
        where: { id: signup.id },
        data: { status: SignupStatus.CANCELLED },
      }),
      prisma.shift.update({
        where: { id: shiftId },
        data: {
          currentVolunteers: { decrement: 1 },
          status: ShiftStatus.OPEN,
        },
      }),
    ]);
  },

  async getMySignups(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const signups = await prisma.shiftSignup.findMany({
      where: {
        userEmail: user.email,
        status: SignupStatus.CONFIRMED,
        shift: {
          date: { gte: new Date(new Date().toISOString().split('T')[0]) },
          status: { not: ShiftStatus.CANCELLED },
        },
      },
      include: {
        shift: {
          select: {
            id: true,
            title: true,
            description: true,
            date: true,
            startTime: true,
            endTime: true,
            location: true,
            maxVolunteers: true,
            currentVolunteers: true,
            status: true,
          },
        },
      },
      orderBy: { shift: { date: 'asc' } },
    });

    return signups;
  },

  async getPublicShifts() {
    const shifts = await prisma.shift.findMany({
      where: {
        isPublic: true,
        status: { not: ShiftStatus.CANCELLED },
        date: { gte: new Date(new Date().toISOString().split('T')[0]) },
      },
      select: {
        id: true,
        title: true,
        description: true,
        date: true,
        startTime: true,
        endTime: true,
        location: true,
        maxVolunteers: true,
        currentVolunteers: true,
        status: true,
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    return shifts;
  },

  async emailShiftDetails(shiftId: string) {
    const shift = await prisma.shift.findUnique({
      where: { id: shiftId },
      include: {
        signups: {
          where: { status: SignupStatus.CONFIRMED },
        },
      },
    });

    if (!shift) {
      throw new AppError(404, 'Shift not found', 'SHIFT_NOT_FOUND');
    }

    const shiftDate = new Date(shift.date);
    const dateStr = shiftDate.toLocaleDateString('en-CA', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const htmlTemplate = emailService.loadTemplate('shift-details', 'html');
    const txtTemplate = emailService.loadTemplate('shift-details', 'txt');
    let orgName = 'Changemaker Lite';
    try { orgName = (await siteSettingsService.get()).organizationName || orgName; } catch { /* use default */ }

    let sent = 0;
    let failed = 0;

    for (const signup of shift.signups) {
      try {
        const vars: Record<string, string> = {
          USER_NAME: signup.userName || signup.userEmail,
          SHIFT_TITLE: shift.title,
          SHIFT_DATE: dateStr,
          SHIFT_START_TIME: shift.startTime,
          SHIFT_END_TIME: shift.endTime,
          SHIFT_LOCATION: shift.location || 'TBD',
          SHIFT_DESCRIPTION: shift.description || '',
          CURRENT_VOLUNTEERS: shift.currentVolunteers.toString(),
          MAX_VOLUNTEERS: shift.maxVolunteers.toString(),
          SHIFT_STATUS: shift.status,
          ORGANIZATION_NAME: orgName,
        };

        const html = emailService.processTemplate(htmlTemplate, vars);
        const text = emailService.processTemplate(txtTemplate, vars);

        const result = await emailService.sendEmail({
          to: signup.userEmail,
          subject: `Shift Details — ${shift.title}`,
          html,
          text,
        });

        if (result.success) {
          sent++;
        } else {
          failed++;
        }
      } catch (err) {
        logger.error(`Failed to send shift details to ${signup.userEmail}:`, err);
        failed++;
      }
    }

    return { sent, failed };
  },

  async getCalendarData(startDate: string, endDate: string) {
    const shifts = await prisma.shift.findMany({
      where: {
        date: {
          gte: new Date(startDate),
          lte: new Date(endDate),
        },
      },
      include: {
        cut: { select: { id: true, name: true } },
        signups: true,
        series: { select: { id: true, frequency: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    // Group by date
    const dateMap: Record<string, { count: number; shifts: any[] }> = {};

    for (const shift of shifts) {
      const dateKey = shift.date.toISOString().split('T')[0];

      if (!dateMap[dateKey]) {
        dateMap[dateKey] = { count: 0, shifts: [] };
      }

      dateMap[dateKey].count++;
      dateMap[dateKey].shifts.push(shift);
    }

    return { dates: dateMap };
  },
};
