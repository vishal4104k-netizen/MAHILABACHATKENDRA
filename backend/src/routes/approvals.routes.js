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
  approveUserSchema,
  rejectUserSchema,
  requestInfoSchema,
} from '../validators/registration.validators.js';

const router = Router();
router.use(authenticate);
router.use(authorizePermissions('approvals:manage'));

router.get('/pending', async (req, res, next) => {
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
        districtId: true,
        talukaId: true,
        villageId: true,
        createdAt: true,
        district: { select: { id: true, name: true } },
        taluka: { select: { id: true, name: true } },
        village: { select: { id: true, name: true } },
        role: { select: { code: true, name: true } },
        membershipRequests: {
          where: { status: 'PENDING' },
          include: { group: { select: { id: true, name: true, groupCode: true } } },
        },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/history', async (req, res, next) => {
  try {
    const items = await prisma.userApproval.findMany({
      where: {
        user: subordinateUserScopeWhere(req.user),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { id: true, fullName: true, phone: true, approvalStatus: true } },
        reviewedBy: { select: { id: true, fullName: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/approve', validate(approveUserSchema), async (req, res, next) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return next(new ApiError(400, 'Invalid user ID'));
    }
    if (targetUserId === req.user.id) {
      return next(new ApiError(403, 'You cannot approve your own account'));
    }

    const { roleCode, districtId, talukaId, villageId, groupId, reason } = req.body;

    if (!canAssignRole(req.user.roleCode, roleCode)) {
      return next(
        new ApiError(403, `Hierarchy violation: ${req.user.roleCode} cannot assign ${roleCode}`)
      );
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: targetUserId, ...subordinateUserScopeWhere(req.user) },
    });
    if (!targetUser) {
      return next(new ApiError(404, 'Applicant not found or outside your authorized scope'));
    }

    const effectiveDistrictId = districtId ?? targetUser.districtId;
    const effectiveTalukaId = talukaId ?? targetUser.talukaId;
    const effectiveVillageId = villageId ?? targetUser.villageId;
    const effectiveGroupId = groupId ?? targetUser.groupId ?? targetUser.requestedGroupId;

    const scopeCheck = validateActorScope(req.user, {
      districtId: effectiveDistrictId,
      talukaId: effectiveTalukaId,
      villageId: effectiveVillageId,
      groupId: effectiveGroupId,
    });
    if (!scopeCheck.valid) {
      return next(new ApiError(403, scopeCheck.reason));
    }

    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      return next(new ApiError(400, `Role not found: ${roleCode}`));
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: targetUserId },
        data: {
          roleId: role.id,
          approvalStatus: 'APPROVED',
          isActive: true,
          districtId: effectiveDistrictId,
          talukaId: effectiveTalukaId,
          villageId: effectiveVillageId,
          groupId: effectiveGroupId,
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          approvalStatus: true,
          role: { select: { code: true, name: true } },
        },
      });

      const approval = await tx.userApproval.create({
        data: {
          userId: targetUserId,
          status: 'APPROVED',
          reviewedById: req.user.id,
          reason,
          reviewedAt: new Date(),
        },
      });

      const assignment = await tx.roleAssignment.create({
        data: {
          userId: targetUserId,
          roleId: role.id,
          districtId: effectiveDistrictId,
          talukaId: effectiveTalukaId,
          villageId: effectiveVillageId,
          groupId: effectiveGroupId,
          assignedById: req.user.id,
          status: 'ACTIVE',
          reason,
        },
      });

      await tx.notification.create({
        data: {
          userId: targetUserId,
          title: 'Account Approved',
          message: `Your account has been approved as ${role.name}.`,
          type: 'APPROVAL_DECISION',
        },
      });

      return { user: updatedUser, approval, assignment };
    });

    await logAudit({
      userId: req.user.id,
      action: 'USER_APPROVED',
      entityType: 'User',
      entityId: targetUserId,
      newValues: { roleCode, districtId: effectiveDistrictId, talukaId: effectiveTalukaId, villageId: effectiveVillageId, groupId: effectiveGroupId, reason },
      req,
    });

    return res.status(200).json(new ApiResponse(200, result, 'User approved and role assigned'));
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/reject', validate(rejectUserSchema), async (req, res, next) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return next(new ApiError(400, 'Invalid user ID'));
    }
    if (targetUserId === req.user.id) {
      return next(new ApiError(403, 'You cannot reject your own account'));
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: targetUserId, ...subordinateUserScopeWhere(req.user) },
    });
    if (!targetUser) {
      return next(new ApiError(404, 'Applicant not found or outside your authorized scope'));
    }

    const { reason } = req.body;
    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: targetUserId },
        data: { approvalStatus: 'REJECTED', isActive: false },
      });

      const approval = await tx.userApproval.create({
        data: {
          userId: targetUserId,
          status: 'REJECTED',
          reviewedById: req.user.id,
          reason,
          reviewedAt: new Date(),
        },
      });

      await tx.notification.create({
        data: {
          userId: targetUserId,
          title: 'Registration Rejected',
          message: `Your registration was rejected: ${reason}`,
          type: 'APPROVAL_DECISION',
        },
      });

      return { user: updatedUser, approval };
    });

    await logAudit({
      userId: req.user.id,
      action: 'USER_REJECTED',
      entityType: 'User',
      entityId: targetUserId,
      newValues: { reason },
      req,
    });

    return res.status(200).json(new ApiResponse(200, result, 'User registration rejected'));
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/request-information', validate(requestInfoSchema), async (req, res, next) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return next(new ApiError(400, 'Invalid user ID'));
    }

    const targetUser = await prisma.user.findFirst({
      where: { id: targetUserId, ...subordinateUserScopeWhere(req.user) },
    });
    if (!targetUser) {
      return next(new ApiError(404, 'Applicant not found or outside your authorized scope'));
    }

    const { notes } = req.body;
    const result = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUserId },
        data: { approvalStatus: 'NEEDS_INFORMATION' },
      });

      const approval = await tx.userApproval.create({
        data: {
          userId: targetUserId,
          status: 'NEEDS_INFORMATION',
          reviewedById: req.user.id,
          notes,
          reviewedAt: new Date(),
        },
      });

      await tx.notification.create({
        data: {
          userId: targetUserId,
          title: 'Additional Information Requested',
          message: notes,
          type: 'APPROVAL_INFO_REQUEST',
        },
      });

      return approval;
    });

    await logAudit({
      userId: req.user.id,
      action: 'USER_NEEDS_INFORMATION',
      entityType: 'User',
      entityId: targetUserId,
      newValues: { notes },
      req,
    });

    return res.status(200).json(new ApiResponse(200, { approval: result }, 'Information requested'));
  } catch (err) {
    return next(err);
  }
});

export default router;
