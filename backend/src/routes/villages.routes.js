import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { villageScopeWhere } from '../utils/scopeFilters.js';
import { createVillageSchema, updateVillageSchema } from '../validators/geography.validators.js';

const router = Router();
router.use(authenticate);

router.get('/', authorizePermissions('hierarchy:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const search = (req.query.search || '').toString().trim();
    const talukaId = req.query.talukaId ? Number(req.query.talukaId) : null;
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;

    const where = {
      ...villageScopeWhere(req.user),
      ...(talukaId ? { talukaId } : {}),
      ...(districtId ? { taluka: { districtId } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
              { pinCode: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.village.count({ where }),
      prisma.village.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          taluka: {
            select: {
              id: true,
              name: true,
              district: { select: { id: true, name: true } },
            },
          },
          _count: { select: { groups: true } },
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

router.post(
  '/',
  authorizePermissions('hierarchy:write'),
  validate(createVillageSchema),
  async (req, res, next) => {
    try {
      const taluka = await prisma.taluka.findUnique({ where: { id: req.body.talukaId } });
      if (!taluka) {
        return next(new ApiError(404, 'Parent taluka not found'));
      }

      if (
        req.user.roleCode === 'DISTRICT_MANAGER' &&
        req.user.districtId !== taluka.districtId
      ) {
        return next(new ApiError(403, 'Cannot create village outside your assigned district'));
      }
      if (req.user.roleCode === 'TALUKA_MANAGER' && req.user.talukaId !== taluka.id) {
        return next(new ApiError(403, 'Cannot create village outside your assigned taluka'));
      }

      const village = await prisma.village.create({
        data: req.body,
        include: {
          taluka: {
            select: {
              id: true,
              name: true,
              district: { select: { id: true, name: true } },
            },
          },
        },
      });

      await logAudit({
        userId: req.user.id,
        action: 'VILLAGE_CREATED',
        entityType: 'Village',
        entityId: village.id,
        newValues: req.body,
        req,
      });

      return res.status(201).json(new ApiResponse(201, { village }, 'Village created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('hierarchy:write'),
  validate(updateVillageSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid village ID'));
      }

      const existing = await prisma.village.findUnique({
        where: { id },
        include: { taluka: true },
      });
      if (!existing) {
        return next(new ApiError(404, 'Village not found'));
      }

      if (
        req.user.roleCode === 'DISTRICT_MANAGER' &&
        req.user.districtId !== existing.taluka.districtId
      ) {
        return next(new ApiError(403, 'Cannot update village outside your assigned district'));
      }
      if (req.user.roleCode === 'TALUKA_MANAGER' && req.user.talukaId !== existing.talukaId) {
        return next(new ApiError(403, 'Cannot update village outside your assigned taluka'));
      }

      const village = await prisma.village.update({
        where: { id },
        data: req.body,
      });

      await logAudit({
        userId: req.user.id,
        action: 'VILLAGE_UPDATED',
        entityType: 'Village',
        entityId: id,
        oldValues: existing,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { village }, 'Village updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
