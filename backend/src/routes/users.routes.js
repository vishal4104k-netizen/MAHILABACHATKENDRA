import { Router } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { canAssignRole, ROLE_RANK, subordinateUserScopeWhere } from '../utils/hierarchy.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createUserSchema, updateUserSchema } from '../validators/auth.validators.js';
import { updateUserStatusSchema } from '../validators/registration.validators.js';

const router = Router();
router.use(authenticate);

router.get('/', authorizePermissions('users:manage'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search || '').toString().trim();
    const roleCode = req.query.roleCode ? String(req.query.roleCode) : null;
    const approvalStatus = req.query.approvalStatus ? String(req.query.approvalStatus) : null;
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;
    const talukaId = req.query.talukaId ? Number(req.query.talukaId) : null;
    const villageId = req.query.villageId ? Number(req.query.villageId) : null;
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;

    const baseScope = subordinateUserScopeWhere(req.user);
    const where = {
      ...baseScope,
      ...(roleCode ? { role: { code: roleCode } } : {}),
      ...(approvalStatus ? { approvalStatus } : {}),
      ...(districtId ? { districtId } : {}),
      ...(talukaId ? { talukaId } : {}),
      ...(villageId ? { villageId } : {}),
      ...(groupId ? { groupId } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, users, allScopedForStats] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          approvalStatus: true,
          lastLoginAt: true,
          districtId: true,
          talukaId: true,
          villageId: true,
          groupId: true,
          memberId: true,
          createdAt: true,
          role: { select: { id: true, code: true, name: true } },
          district: { select: { id: true, name: true } },
          taluka: { select: { id: true, name: true } },
          village: { select: { id: true, name: true } },
          group: { select: { id: true, name: true } },
        },
      }),
      prisma.user.groupBy({
        by: ['approvalStatus'],
        where: baseScope,
        _count: { id: true },
      }),
    ]);

    const statusCounts = {
      total: 0,
      APPROVED: 0,
      PENDING: 0,
      REJECTED: 0,
      SUSPENDED: 0,
      NEEDS_INFORMATION: 0,
    };
    for (const row of allScopedForStats) {
      statusCounts[row.approvalStatus] = row._count.id;
      statusCounts.total += row._count.id;
    }

    return res.status(200).json(
      new ApiResponse(200, {
        items: users,
        stats: statusCounts,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.get('/pending', authorizePermissions('approvals:manage'), async (req, res, next) => {
  try {
    const where = {
      ...subordinateUserScopeWhere(req.user),
      approvalStatus: { in: ['PENDING', 'NEEDS_INFORMATION'] },
    };

    const items = await prisma.user.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        address: true,
        approvalStatus: true,
        requestedGroupId: true,
        createdAt: true,
        district: { select: { id: true, name: true } },
        taluka: { select: { id: true, name: true } },
        village: { select: { id: true, name: true } },
        role: { select: { code: true, name: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authorizePermissions('users:manage'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new ApiError(400, 'Invalid user ID'));
    }

    const user = await prisma.user.findFirst({
      where: { id, ...subordinateUserScopeWhere(req.user) },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        address: true,
        isActive: true,
        approvalStatus: true,
        requestedGroupId: true,
        district: { select: { id: true, name: true } },
        taluka: { select: { id: true, name: true } },
        village: { select: { id: true, name: true } },
        group: { select: { id: true, name: true } },
        role: { select: { id: true, code: true, name: true } },
        userApprovals: {
          orderBy: { createdAt: 'desc' },
          include: { reviewedBy: { select: { id: true, fullName: true } } },
        },
        roleAssignments: {
          orderBy: { assignedAt: 'desc' },
          include: {
            role: { select: { code: true, name: true } },
            assignedBy: { select: { fullName: true } },
          },
        },
      },
    });

    if (!user) {
      return next(new ApiError(404, 'User not found or outside your authorized scope'));
    }

    return res.status(200).json(new ApiResponse(200, { user }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authorizePermissions('users:manage'),
  validate(createUserSchema),
  async (req, res, next) => {
    try {
      const {
        fullName,
        email,
        phone,
        password,
        roleCode,
        districtId,
        talukaId,
        villageId,
        groupId,
        memberId,
        isActive,
      } = req.body;

      if (!canAssignRole(req.user.roleCode, roleCode)) {
        return next(new ApiError(403, `You are not authorized to create a user with role ${roleCode}`));
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return next(new ApiError(409, 'A user with this email already exists'));
      }

      const role = await prisma.role.findUnique({ where: { code: roleCode } });
      if (!role) {
        return next(new ApiError(400, `Role not found: ${roleCode}`));
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const created = await prisma.user.create({
        data: {
          fullName,
          email,
          phone: phone || null,
          passwordHash,
          roleId: role.id,
          districtId: districtId || null,
          talukaId: talukaId || null,
          villageId: villageId || null,
          groupId: groupId || null,
          memberId: memberId || null,
          isActive: isActive ?? true,
          approvalStatus: 'APPROVED',
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          approvalStatus: true,
          districtId: true,
          talukaId: true,
          villageId: true,
          groupId: true,
          memberId: true,
          role: { select: { id: true, code: true, name: true } },
        },
      });

      await logAudit({
        userId: req.user.id,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: created.id,
        newValues: { fullName: created.fullName, email: created.email, roleCode },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { user: created }, 'User created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id/status',
  authorizePermissions('users:manage'),
  validate(updateUserStatusSchema),
  async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isInteger(userId) || userId <= 0) {
        return next(new ApiError(400, 'Invalid user ID'));
      }
      if (userId === req.user.id) {
        return next(new ApiError(403, 'You cannot change your own approval or suspension status'));
      }

      const target = await prisma.user.findFirst({
        where: { id: userId, ...subordinateUserScopeWhere(req.user) },
        include: { role: true },
      });
      if (!target) {
        return next(new ApiError(404, 'User not found or outside your authorized scope'));
      }

      if (
        req.user.roleCode !== 'SUPER_ADMIN' &&
        ROLE_RANK[target.role.code] >= ROLE_RANK[req.user.roleCode]
      ) {
        return next(new ApiError(403, 'Cannot modify status of a superior or peer-level user'));
      }

      const { approvalStatus, isActive, reason } = req.body;
      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: userId },
          data: {
            approvalStatus,
            isActive: isActive ?? (approvalStatus === 'APPROVED'),
          },
          select: {
            id: true,
            fullName: true,
            approvalStatus: true,
            isActive: true,
            role: { select: { code: true, name: true } },
          },
        });

        await tx.userApproval.create({
          data: {
            userId,
            status: approvalStatus,
            reviewedById: req.user.id,
            reason: reason || `Status updated to ${approvalStatus}`,
            reviewedAt: new Date(),
          },
        });

        return u;
      });

      await logAudit({
        userId: req.user.id,
        action: 'USER_STATUS_UPDATED',
        entityType: 'User',
        entityId: userId,
        oldValues: { approvalStatus: target.approvalStatus, isActive: target.isActive },
        newValues: { approvalStatus, reason },
        req,
      });

      return res.status(200).json(new ApiResponse(200, { user: updated }, 'User status updated'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('users:manage'),
  validate(updateUserSchema),
  async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isInteger(userId) || userId <= 0) {
        return next(new ApiError(400, 'Invalid user ID'));
      }

      const existing = await prisma.user.findFirst({
        where: { id: userId, ...subordinateUserScopeWhere(req.user) },
        include: { role: true },
      });
      if (!existing) {
        return next(new ApiError(404, 'User not found or outside your authorized scope'));
      }

      const data = { ...req.body };
      if (data.roleCode) {
        if (userId === req.user.id) {
          return next(new ApiError(403, 'You cannot modify your own role'));
        }
        if (!canAssignRole(req.user.roleCode, data.roleCode)) {
          return next(new ApiError(403, `Forbidden: cannot assign role ${data.roleCode}`));
        }
        const role = await prisma.role.findUnique({ where: { code: data.roleCode } });
        if (!role) {
          return next(new ApiError(400, `Role not found: ${data.roleCode}`));
        }
        data.roleId = role.id;
        delete data.roleCode;
      }

      const updated = await prisma.user.update({
        where: { id: userId },
        data,
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          approvalStatus: true,
          districtId: true,
          talukaId: true,
          villageId: true,
          groupId: true,
          memberId: true,
          role: { select: { id: true, code: true, name: true } },
        },
      });

      await logAudit({
        userId: req.user.id,
        action: 'USER_UPDATED',
        entityType: 'User',
        entityId: updated.id,
        oldValues: { roleCode: existing.role.code, isActive: existing.isActive },
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { user: updated }, 'User updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
