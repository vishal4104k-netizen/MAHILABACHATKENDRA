import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import {
  canAssignRole,
  subordinateUserScopeWhere,
  validateActorScope,
} from '../utils/hierarchy.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  createRoleAssignmentSchema,
  revokeRoleAssignmentSchema,
} from '../validators/registration.validators.js';

const router = Router();
router.use(authenticate);
router.use(authorizePermissions('roles:assign'));

router.get('/', async (req, res, next) => {
  try {
    const items = await prisma.roleAssignment.findMany({
      where: {
        user: subordinateUserScopeWhere(req.user),
      },
      orderBy: { assignedAt: 'desc' },
      take: 100,
      include: {
        user: { select: { id: true, fullName: true, phone: true, email: true } },
        role: { select: { id: true, code: true, name: true } },
        district: { select: { id: true, name: true } },
        taluka: { select: { id: true, name: true } },
        village: { select: { id: true, name: true } },
        group: { select: { id: true, name: true, groupCode: true } },
        assignedBy: { select: { id: true, fullName: true } },
        revokedBy: { select: { id: true, fullName: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createRoleAssignmentSchema), async (req, res, next) => {
  try {
    const { userId, roleCode, districtId, talukaId, villageId, groupId, reason } = req.body;

    if (userId === req.user.id) {
      return next(new ApiError(403, 'You cannot modify your own role'));
    }

    if (!canAssignRole(req.user.roleCode, roleCode)) {
      return next(
        new ApiError(403, `Hierarchy violation: ${req.user.roleCode} cannot assign ${roleCode}`)
      );
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: userId, ...subordinateUserScopeWhere(req.user) },
    });
    if (!targetUser) {
      return next(new ApiError(404, 'Target user not found or outside your authorized scope'));
    }

    const effectiveScope = {
      districtId: districtId ?? targetUser.districtId,
      talukaId: talukaId ?? targetUser.talukaId,
      villageId: villageId ?? targetUser.villageId,
      groupId: groupId ?? targetUser.groupId,
    };

    const scopeCheck = validateActorScope(req.user, effectiveScope);
    if (!scopeCheck.valid) {
      return next(new ApiError(403, scopeCheck.reason));
    }

    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      return next(new ApiError(400, `Role not found: ${roleCode}`));
    }

    const assignment = await prisma.$transaction(async (tx) => {
      await tx.roleAssignment.updateMany({
        where: { userId, status: 'ACTIVE' },
        data: {
          status: 'REVOKED',
          revokedById: req.user.id,
          revokedAt: new Date(),
          revokeReason: 'Superseded by new role assignment',
        },
      });

      const created = await tx.roleAssignment.create({
        data: {
          userId,
          roleId: role.id,
          ...effectiveScope,
          assignedById: req.user.id,
          status: 'ACTIVE',
          reason,
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          roleId: role.id,
          approvalStatus: 'APPROVED',
          isActive: true,
          ...effectiveScope,
        },
      });

      await tx.notification.create({
        data: {
          userId,
          title: 'Role Updated',
          message: `You have been assigned the role: ${role.name}.`,
          type: 'ROLE_ASSIGNED',
        },
      });

      return created;
    });

    await logAudit({
      userId: req.user.id,
      action: 'ROLE_ASSIGNED',
      entityType: 'RoleAssignment',
      entityId: assignment.id,
      newValues: { userId, roleCode, ...effectiveScope, reason },
      req,
    });

    return res.status(201).json(new ApiResponse(201, { assignment }, 'Role assigned successfully'));
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/revoke', validate(revokeRoleAssignmentSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new ApiError(400, 'Invalid assignment ID'));
    }

    const existing = await prisma.roleAssignment.findFirst({
      where: { id, user: subordinateUserScopeWhere(req.user) },
      include: { role: true },
    });
    if (!existing) {
      return next(new ApiError(404, 'Role assignment not found or outside your authorized scope'));
    }
    if (existing.userId === req.user.id) {
      return next(new ApiError(403, 'You cannot revoke your own role'));
    }
    if (existing.status === 'REVOKED') {
      return next(new ApiError(400, 'Role assignment is already revoked'));
    }
    if (!canAssignRole(req.user.roleCode, existing.role.code)) {
      return next(new ApiError(403, `Cannot revoke role ${existing.role.code}`));
    }

    const pendingRole = await prisma.role.findUnique({ where: { code: 'PENDING_MEMBER' } });

    const revoked = await prisma.$transaction(async (tx) => {
      const updated = await tx.roleAssignment.update({
        where: { id },
        data: {
          status: 'REVOKED',
          revokedById: req.user.id,
          revokedAt: new Date(),
          revokeReason: req.body.revokeReason,
        },
      });

      if (pendingRole) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            roleId: pendingRole.id,
            approvalStatus: 'PENDING',
          },
        });
      }

      return updated;
    });

    await logAudit({
      userId: req.user.id,
      action: 'ROLE_REVOKED',
      entityType: 'RoleAssignment',
      entityId: id,
      newValues: { userId: existing.userId, revokeReason: req.body.revokeReason },
      req,
    });

    return res.status(200).json(new ApiResponse(200, { assignment: revoked }, 'Role revoked'));
  } catch (err) {
    return next(err);
  }
});

export default router;
