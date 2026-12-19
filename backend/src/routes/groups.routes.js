import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import {
  createGroupSchema,
  groupPolicySchema,
  updateGroupSchema,
} from '../validators/geography.validators.js';

const router = Router();
router.use(authenticate);

function checkVillageWriteScope(user, village) {
  if (user.roleCode === 'SUPER_ADMIN') return true;
  if (user.roleCode === 'DISTRICT_MANAGER') return user.districtId === village.taluka.districtId;
  if (user.roleCode === 'TALUKA_MANAGER') return user.talukaId === village.talukaId;
  if (user.roleCode === 'VILLAGE_AGENT') return user.villageId === village.id;
  return false;
}

router.get('/', authorizePermissions('groups:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search || '').toString().trim();
    const villageId = req.query.villageId ? Number(req.query.villageId) : null;
    const status = req.query.status ? req.query.status.toString() : null;

    const where = {
      ...groupScopeWhere(req.user),
      ...(villageId ? { villageId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { groupCode: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.group.count({ where }),
      prisma.group.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          village: {
            select: {
              id: true,
              name: true,
              taluka: {
                select: {
                  id: true,
                  name: true,
                  district: { select: { id: true, name: true } },
                },
              },
            },
          },
          leaderMember: { select: { id: true, fullName: true, memberCode: true } },
          policies: { where: { isActive: true }, take: 1 },
          _count: { select: { memberships: { where: { status: 'ACTIVE' } }, bankAccounts: true } },
        },
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(200, {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authorizePermissions('groups:read'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new ApiError(400, 'Invalid group ID'));
    }

    const group = await prisma.group.findFirst({
      where: {
        id,
        ...groupScopeWhere(req.user),
      },
      include: {
        village: {
          include: {
            taluka: { include: { district: true } },
          },
        },
        leaderMember: { select: { id: true, fullName: true, memberCode: true, contactNumber: true } },
        policies: { where: { isActive: true }, take: 1 },
        bankAccounts: { where: { isActive: true } },
        _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
      },
    });

    if (!group) {
      return next(new ApiError(404, 'Group not found or outside your authorized scope'));
    }

    return res.status(200).json(new ApiResponse(200, { group }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  authorizePermissions('groups:write'),
  validate(createGroupSchema),
  async (req, res, next) => {
    try {
      const { groupCode, name, villageId, registrationDate, status, policy } = req.body;

      const village = await prisma.village.findUnique({
        where: { id: villageId },
        include: { taluka: true },
      });
      if (!village) {
        return next(new ApiError(404, 'Village not found'));
      }

      if (!checkVillageWriteScope(req.user, village)) {
        return next(new ApiError(403, 'Cannot create group outside your authorized geographic area'));
      }

      const existing = await prisma.group.findUnique({ where: { groupCode } });
      if (existing) {
        return next(new ApiError(409, 'A group with this Group Code already exists'));
      }

      const created = await prisma.$transaction(async (tx) => {
        const group = await tx.group.create({
          data: {
            groupCode,
            name,
            villageId,
            registrationDate: new Date(registrationDate),
            status: status || 'ACTIVE',
          },
        });

        const groupPolicy = await tx.groupPolicy.create({
          data: {
            groupId: group.id,
            ...policy,
            isActive: true,
          },
        });

        return { ...group, policies: [groupPolicy] };
      });

      await logAudit({
        userId: req.user.id,
        action: 'GROUP_CREATED',
        entityType: 'Group',
        entityId: created.id,
        newValues: { groupCode, name, villageId, policy },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { group: created }, 'Group created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('groups:write'),
  validate(updateGroupSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid group ID'));
      }

      const existing = await prisma.group.findFirst({
        where: { id, ...groupScopeWhere(req.user) },
      });
      if (!existing) {
        return next(new ApiError(404, 'Group not found or outside your authorized scope'));
      }

      const updated = await prisma.group.update({
        where: { id },
        data: req.body,
      });

      await logAudit({
        userId: req.user.id,
        action: 'GROUP_UPDATED',
        entityType: 'Group',
        entityId: id,
        oldValues: existing,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { group: updated }, 'Group updated'));
    } catch (err) {
      return next(err);
    }
  }
);

router.put(
  '/:id/policy',
  authorizePermissions('groups:write'),
  validate(groupPolicySchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid group ID'));
      }

      const existing = await prisma.group.findFirst({
        where: { id, ...groupScopeWhere(req.user) },
      });
      if (!existing) {
        return next(new ApiError(404, 'Group not found or outside your authorized scope'));
      }

      const newPolicy = await prisma.$transaction(async (tx) => {
        await tx.groupPolicy.updateMany({
          where: { groupId: id, isActive: true },
          data: { isActive: false },
        });
        return tx.groupPolicy.create({
          data: {
            groupId: id,
            ...req.body,
            isActive: true,
          },
        });
      });

      await logAudit({
        userId: req.user.id,
        action: 'GROUP_POLICY_UPDATED',
        entityType: 'GroupPolicy',
        entityId: newPolicy.id,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { policy: newPolicy }, 'Group policy updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
