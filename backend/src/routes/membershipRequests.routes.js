import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { generateCode } from '../utils/financialMath.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  createInvitationCodeSchema,
  createMembershipRequestSchema,
  rejectMembershipSchema,
} from '../validators/registration.validators.js';

const router = Router();
router.use(authenticate);

function membershipRequestScopeWhere(user) {
  if (['MEMBER', 'PENDING_MEMBER'].includes(user.roleCode)) {
    return { userId: user.id };
  }
  return { group: groupScopeWhere(user) };
}

router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : null;
    const where = {
      ...membershipRequestScopeWhere(req.user),
      ...(status ? { status } : {}),
    };

    const items = await prisma.membershipRequest.findMany({
      where,
      orderBy: { requestedAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, phone: true, email: true, approvalStatus: true } },
        group: {
          select: {
            id: true,
            groupCode: true,
            name: true,
            village: { select: { id: true, name: true } },
          },
        },
        reviewedBy: { select: { id: true, fullName: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post('/', validate(createMembershipRequestSchema), async (req, res, next) => {
  try {
    const { userId, groupId, invitationCode, requestType } = req.body;
    const targetUserId =
      requestType === 'LEADER_INVITE' && userId ? userId : req.user.id;

    if (requestType === 'LEADER_INVITE' && !req.user.permissions.includes('memberships:manage') && req.user.roleCode !== 'SUPER_ADMIN') {
      return next(new ApiError(403, 'Only authorized coordinators or Group Leaders can invite users'));
    }

    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group || group.status !== 'ACTIVE') {
      return next(new ApiError(404, 'Target savings group not found or inactive'));
    }

    if (requestType === 'LEADER_INVITE') {
      const allowedGroup = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!allowedGroup) {
        return next(new ApiError(403, 'Cannot invite users to a group outside your scope'));
      }
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      return next(new ApiError(404, 'Target user not found'));
    }

    // Enforce single-group membership policy
    if (targetUser.memberId) {
      const activeMembership = await prisma.groupMembership.findFirst({
        where: { memberId: targetUser.memberId, status: 'ACTIVE' },
      });
      if (activeMembership) {
        return next(new ApiError(409, 'User already has an active group membership'));
      }
    }

    const existingPending = await prisma.membershipRequest.findFirst({
      where: { userId: targetUserId, groupId, status: 'PENDING' },
    });
    if (existingPending) {
      return next(new ApiError(409, 'A pending membership request already exists for this group'));
    }

    let inviteId = null;
    if (invitationCode) {
      const invite = await prisma.invitationCode.findUnique({
        where: { code: invitationCode.trim().toUpperCase() },
      });
      if (!invite || !invite.isActive || invite.groupId !== groupId || invite.usedCount >= invite.maxUses) {
        return next(new ApiError(400, 'Invalid or expired invitation code for this group'));
      }
      inviteId = invite.id;
    }

    const created = await prisma.membershipRequest.create({
      data: {
        userId: targetUserId,
        groupId,
        invitationCodeId: inviteId,
        requestType,
        status: 'PENDING',
        requestedById: req.user.id,
      },
    });

    await logAudit({
      userId: req.user.id,
      action: 'MEMBERSHIP_REQUEST_CREATED',
      entityType: 'MembershipRequest',
      entityId: created.id,
      newValues: { targetUserId, groupId, requestType },
      req,
    });

    return res.status(201).json(new ApiResponse(201, { membershipRequest: created }, 'Membership request submitted'));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/:id/approve',
  authorizePermissions('memberships:manage'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid request ID'));
      }

      const requestRecord = await prisma.membershipRequest.findFirst({
        where: { id, group: groupScopeWhere(req.user) },
        include: {
          user: true,
          group: { include: { village: { include: { taluka: true } } } },
        },
      });

      if (!requestRecord) {
        return next(new ApiError(404, 'Membership request not found or outside your scope'));
      }
      if (requestRecord.status !== 'PENDING') {
        return next(new ApiError(400, `Request is already ${requestRecord.status}`));
      }

      if (requestRecord.user.memberId) {
        const activeMembership = await prisma.groupMembership.findFirst({
          where: { memberId: requestRecord.user.memberId, status: 'ACTIVE' },
        });
        if (activeMembership) {
          return next(new ApiError(409, 'User is already an active member of a group'));
        }
      }

      const memberRole = await prisma.role.findUnique({ where: { code: 'MEMBER' } });
      if (!memberRole) {
        return next(new ApiError(500, 'MEMBER role not configured'));
      }

      const result = await prisma.$transaction(async (tx) => {
        let memberId = requestRecord.user.memberId;

        if (!memberId) {
          const member = await tx.member.create({
            data: {
              memberCode: generateCode('MEM'),
              fullName: requestRecord.user.fullName,
              contactNumber: requestRecord.user.phone || '0000000000',
              address: requestRecord.user.address || null,
              joiningDate: new Date(),
              status: 'ACTIVE',
            },
          });
          memberId = member.id;
        }

        await tx.groupMembership.create({
          data: {
            groupId: requestRecord.groupId,
            memberId,
            joiningDate: new Date(),
            status: 'ACTIVE',
          },
        });

        const updatedRequest = await tx.membershipRequest.update({
          where: { id },
          data: {
            status: 'APPROVED',
            reviewedById: req.user.id,
            reviewedAt: new Date(),
          },
        });

        // Upgrade PENDING_MEMBER -> MEMBER and link group & member profile
        const currentUserRole = await tx.role.findUnique({ where: { id: requestRecord.user.roleId } });
        const shouldUpgradeRole = !currentUserRole || currentUserRole.code === 'PENDING_MEMBER';

        await tx.user.update({
          where: { id: requestRecord.userId },
          data: {
            memberId,
            groupId: requestRecord.groupId,
            villageId: requestRecord.group.villageId,
            talukaId: requestRecord.group.village.talukaId,
            districtId: requestRecord.group.village.taluka.districtId,
            approvalStatus: 'APPROVED',
            isActive: true,
            ...(shouldUpgradeRole ? { roleId: memberRole.id } : {}),
          },
        });

        await tx.notification.create({
          data: {
            userId: requestRecord.userId,
            title: 'Group Membership Approved',
            message: `You have been added to ${requestRecord.group.name}.`,
            type: 'MEMBERSHIP_APPROVED',
          },
        });

        return updatedRequest;
      });

      await logAudit({
        userId: req.user.id,
        action: 'MEMBERSHIP_REQUEST_APPROVED',
        entityType: 'MembershipRequest',
        entityId: id,
        newValues: { userId: requestRecord.userId, groupId: requestRecord.groupId },
        req,
      });

      return res.status(200).json(new ApiResponse(200, { membershipRequest: result }, 'Membership approved'));
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/reject',
  authorizePermissions('memberships:manage'),
  validate(rejectMembershipSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid request ID'));
      }

      const requestRecord = await prisma.membershipRequest.findFirst({
        where: { id, group: groupScopeWhere(req.user) },
      });
      if (!requestRecord) {
        return next(new ApiError(404, 'Membership request not found or outside your scope'));
      }
      if (requestRecord.status !== 'PENDING') {
        return next(new ApiError(400, `Request is already ${requestRecord.status}`));
      }

      const updated = await prisma.$transaction(async (tx) => {
        const reqUpd = await tx.membershipRequest.update({
          where: { id },
          data: {
            status: 'REJECTED',
            reviewedById: req.user.id,
            rejectionReason: req.body.rejectionReason,
            reviewedAt: new Date(),
          },
        });

        await tx.notification.create({
          data: {
            userId: requestRecord.userId,
            title: 'Membership Request Rejected',
            message: `Your membership request was rejected: ${req.body.rejectionReason}`,
            type: 'MEMBERSHIP_REJECTED',
          },
        });

        return reqUpd;
      });

      await logAudit({
        userId: req.user.id,
        action: 'MEMBERSHIP_REQUEST_REJECTED',
        entityType: 'MembershipRequest',
        entityId: id,
        newValues: { rejectionReason: req.body.rejectionReason },
        req,
      });

      return res.status(200).json(new ApiResponse(200, { membershipRequest: updated }, 'Membership rejected'));
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/invitations', authorizePermissions('memberships:manage'), async (req, res, next) => {
  try {
    const items = await prisma.invitationCode.findMany({
      where: { group: groupScopeWhere(req.user) },
      orderBy: { createdAt: 'desc' },
      include: { group: { select: { id: true, name: true, groupCode: true } } },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/invitations',
  authorizePermissions('memberships:manage'),
  validate(createInvitationCodeSchema),
  async (req, res, next) => {
    try {
      const { groupId, maxUses, expiresAt } = req.body;
      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!group) {
        return next(new ApiError(403, 'Group not found or outside your authorized scope'));
      }

      const invite = await prisma.invitationCode.create({
        data: {
          code: generateCode('INV'),
          groupId,
          createdById: req.user.id,
          maxUses,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
        },
      });

      return res.status(201).json(new ApiResponse(201, { invitation: invite }, 'Invitation code created'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
