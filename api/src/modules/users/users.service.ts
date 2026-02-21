import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../middleware/error-handler';
import { getPrimaryRole } from '../../utils/roles';
import type { CreateUserInput, UpdateUserInput, ListUsersInput } from './users.schemas';

const userSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  role: true,
  roles: true,
  status: true,
  permissions: true,
  createdVia: true,
  expiresAt: true,
  expireDays: true,
  lastLoginAt: true,
  emailVerified: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export const usersService = {
  async findAll(filters: ListUsersInput) {
    const { page, limit, search, role, status } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {};

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (role) where.role = role;
    if (status) where.status = status;

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  async findById(id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    return user;
  },

  async create(data: CreateUserInput) {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new AppError(409, 'Email already registered', 'EMAIL_EXISTS');
    }

    const hashedPassword = await bcrypt.hash(data.password, 12);

    // Compute roles array and primary role
    const roles = data.roles && data.roles.length > 0
      ? data.roles
      : [data.role || 'USER'];
    const primaryRole = getPrimaryRole(roles as any);

    const user = await prisma.user.create({
      data: {
        ...data,
        password: hashedPassword,
        role: primaryRole,
        roles: JSON.parse(JSON.stringify(roles)),
        emailVerified: true, // Admin-created users are pre-verified
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : undefined,
      },
      select: userSelect,
    });

    return user;
  },

  async update(id: string, data: UpdateUserInput) {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    if (data.email && data.email !== existing.email) {
      const emailTaken = await prisma.user.findUnique({ where: { email: data.email } });
      if (emailTaken) {
        throw new AppError(409, 'Email already in use', 'EMAIL_EXISTS');
      }
    }

    const updateData: Prisma.UserUpdateInput = { ...data };

    if (data.password) {
      updateData.password = await bcrypt.hash(data.password, 12);
    }

    if (data.expiresAt !== undefined) {
      updateData.expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    }

    // Sync roles and primary role
    if (data.roles) {
      updateData.roles = JSON.parse(JSON.stringify(data.roles));
      updateData.role = getPrimaryRole(data.roles as any);
    } else if (data.role) {
      // If only primary role changed, update roles array too
      const currentRoles = Array.isArray(existing.roles) ? existing.roles as string[] : [existing.role];
      if (!currentRoles.includes(data.role)) {
        updateData.roles = JSON.parse(JSON.stringify([...currentRoles, data.role]));
      }
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      select: userSelect,
    });

    // Invalidate sessions when user is deactivated
    const deactivatedStatuses = ['INACTIVE', 'PENDING_APPROVAL', 'PENDING_VERIFICATION'];
    if (data.status && deactivatedStatuses.includes(data.status)) {
      await prisma.refreshToken.deleteMany({ where: { userId: id } });
    }

    return user;
  },

  async delete(id: string) {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    await prisma.user.delete({ where: { id } });
  },
};
