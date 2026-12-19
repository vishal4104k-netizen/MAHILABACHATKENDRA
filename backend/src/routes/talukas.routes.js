import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { talukaScopeWhere } from '../utils/scopeFilters.js';
import { createTalukaSchema, updateTalukaSchema } from '../validators/geography.validators.js';

const router = Router();
router.use(authenticate);

router.get('/', authorizePermissions('hierarchy:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const search = (req.query.search || '').toString().trim();
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;

    const where = {
      ...talukaScopeWhere(req.user),
      ...(districtId ? { districtId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.taluka.count({ where }),
      prisma.taluka.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          district: { select: { id: true, name: true, code: true } },
          _count: { select: { villages: true } },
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
  validate(createTalukaSchema),
  async (req, res, next) => {
    try {
      if (
        req.user.roleCode === 'DISTRICT_MANAGER' &&
        req.user.districtId !== req.body.districtId
      ) {
        return next(new ApiError(403, 'Cannot create taluka outside your assigned district'));
      }
      if (!['SUPER_ADMIN', 'DISTRICT_MANAGER'].includes(req.user.roleCode)) {
        return next(new ApiError(403, 'Insufficient privileges to create taluka'));
      }

      const district = await prisma.district.findUnique({ where: { id: req.body.districtId } });
      if (!district) {
        return next(new ApiError(404, 'Parent district not found'));
      }

      const taluka = await prisma.taluka.create({
        data: req.body,
        include: { district: { select: { id: true, name: true, code: true } } },
      });

      await logAudit({
        userId: req.user.id,
        action: 'TALUKA_CREATED',
        entityType: 'Taluka',
        entityId: taluka.id,
        newValues: req.body,
        req,
      });

      return res.status(201).json(new ApiResponse(201, { taluka }, 'Taluka created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('hierarchy:write'),
  validate(updateTalukaSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid taluka ID'));
      }

      const existing = await prisma.taluka.findUnique({ where: { id } });
      if (!existing) {
        return next(new ApiError(404, 'Taluka not found'));
      }

      if (
        req.user.roleCode === 'DISTRICT_MANAGER' &&
        req.user.districtId !== existing.districtId
      ) {
        return next(new ApiError(403, 'Cannot update taluka outside your assigned district'));
      }

      const taluka = await prisma.taluka.update({
        where: { id },
        data: req.body,
        include: { district: { select: { id: true, name: true, code: true } } },
      });

      await logAudit({
        userId: req.user.id,
        action: 'TALUKA_UPDATED',
        entityType: 'Taluka',
        entityId: id,
        oldValues: existing,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { taluka }, 'Taluka updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
