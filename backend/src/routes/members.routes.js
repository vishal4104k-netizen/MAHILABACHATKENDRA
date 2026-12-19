import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere, memberScopeWhere } from '../utils/scopeFilters.js';
import { createMemberSchema, updateMemberSchema } from '../validators/member.validators.js';

const router = Router();
router.use(authenticate);

router.get('/', authorizePermissions('members:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search || '').toString().trim();
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const status = req.query.status ? req.query.status.toString() : null;

    const where = {
      ...memberScopeWhere(req.user),
      ...(groupId ? { memberships: { some: { groupId, status: 'ACTIVE' } } } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { memberCode: { contains: search, mode: 'insensitive' } },
              { contactNumber: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, members] = await Promise.all([
      prisma.member.count({ where }),
      prisma.member.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          memberships: {
            where: { status: 'ACTIVE' },
            include: {
              group: {
                select: {
                  id: true,
                  groupCode: true,
                  name: true,
                  leaderMemberId: true,
                  policies: {
                    where: { isActive: true },
                    take: 1,
                    select: { monthlySavingsAmount: true },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(200, {
        items: members,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authorizePermissions('members:read'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new ApiError(400, 'Invalid member ID'));
    }

    const member = await prisma.member.findFirst({
      where: {
        id,
        ...memberScopeWhere(req.user),
      },
      include: {
        memberships: {
          include: {
            group: {
              include: {
                village: { include: { taluka: { include: { district: true } } } },
                policies: { where: { isActive: true }, take: 1 },
              },
            },
          },
        },
        penalties: { orderBy: { chargedDate: 'desc' }, take: 20 },
        loans: { orderBy: { disbursementDate: 'desc' }, take: 20 },
        loanRepayments: { orderBy: { paymentDate: 'desc' }, take: 20 },
      },
    });

    if (!member) {
      return next(new ApiError(404, 'Member not found or outside your authorized scope'));
    }

    const [savingsAgg, penaltyAgg] = await Promise.all([
      prisma.savingsPayment.aggregate({
        where: { memberId: id },
        _sum: { amount: true },
      }),
      prisma.penalty.aggregate({
        where: { memberId: id },
        _sum: { amountCharged: true, amountCollected: true, amountWaived: true },
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(200, {
        member,
        summary: {
          totalSavings: savingsAgg._sum.amount || '0.00',
          totalPenaltyCharged: penaltyAgg._sum.amountCharged || '0.00',
          totalPenaltyCollected: penaltyAgg._sum.amountCollected || '0.00',
          totalPenaltyWaived: penaltyAgg._sum.amountWaived || '0.00',
        },
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authorizePermissions('members:write'),
  validate(createMemberSchema),
  async (req, res, next) => {
    try {
      const {
        memberCode,
        fullName,
        contactNumber,
        address,
        aadhaarLast4,
        groupId,
        joiningDate,
        status,
        isGroupLeader,
      } = req.body;

      // Ensure target group exists and is within caller's authorized scope
      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!group) {
        return next(new ApiError(403, 'Group not found or outside your authorized scope'));
      }

      const existing = await prisma.member.findUnique({ where: { memberCode } });
      if (existing) {
        return next(new ApiError(409, 'A member with this Member ID already exists'));
      }

      const created = await prisma.$transaction(async (tx) => {
        const member = await tx.member.create({
          data: {
            memberCode,
            fullName,
            contactNumber,
            address: address || null,
            aadhaarLast4: aadhaarLast4 || null,
            joiningDate: new Date(joiningDate),
            status: status || 'ACTIVE',
          },
        });

        await tx.groupMembership.create({
          data: {
            groupId,
            memberId: member.id,
            joiningDate: new Date(joiningDate),
            status: status || 'ACTIVE',
          },
        });

        if (isGroupLeader) {
          await tx.group.update({
            where: { id: groupId },
            data: { leaderMemberId: member.id },
          });
        }

        return member;
      });

      await logAudit({
        userId: req.user.id,
        action: 'MEMBER_CREATED',
        entityType: 'Member',
        entityId: created.id,
        newValues: { memberCode, fullName, groupId, isGroupLeader: Boolean(isGroupLeader) },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { member: created }, 'Member created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('members:write'),
  validate(updateMemberSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid member ID'));
      }

      const existing = await prisma.member.findFirst({
        where: { id, ...memberScopeWhere(req.user) },
        include: { memberships: { where: { status: 'ACTIVE' }, take: 1 } },
      });
      if (!existing) {
        return next(new ApiError(404, 'Member not found or outside your authorized scope'));
      }

      const { isGroupLeader, ...memberData } = req.body;

      const updated = await prisma.$transaction(async (tx) => {
        const member = await tx.member.update({
          where: { id },
          data: memberData,
        });

        if (memberData.status) {
          await tx.groupMembership.updateMany({
            where: { memberId: id, status: 'ACTIVE' },
            data: {
              status: memberData.status,
              ...(memberData.status === 'EXITED' ? { exitDate: new Date() } : {}),
            },
          });
        }

        if (isGroupLeader && existing.memberships[0]) {
          await tx.group.update({
            where: { id: existing.memberships[0].groupId },
            data: { leaderMemberId: id },
          });
        }

        return member;
      });

      await logAudit({
        userId: req.user.id,
        action: 'MEMBER_UPDATED',
        entityType: 'Member',
        entityId: id,
        oldValues: existing,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { member: updated }, 'Member updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
