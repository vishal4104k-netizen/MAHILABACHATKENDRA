import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { districtScopeWhere } from '../utils/scopeFilters.js';
import { createDistrictSchema, updateDistrictSchema } from '../validators/geography.validators.js';

const router = Router();
router.use(authenticate);

router.get('/', authorizePermissions('hierarchy:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const search = (req.query.search || '').toString().trim();

    const where = {
      ...districtScopeWhere(req.user),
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
      prisma.district.count({ where }),
      prisma.district.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          _count: { select: { talukas: true } },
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
  validate(createDistrictSchema),
  async (req, res, next) => {
    try {
      if (req.user.roleCode !== 'SUPER_ADMIN') {
        return next(new ApiError(403, 'Only Super Admin can create districts'));
      }

      const existing = await prisma.district.findFirst({
        where: { OR: [{ code: req.body.code }, { name: req.body.name }] },
      });
      if (existing) {
        return next(new ApiError(409, 'District with this code or name already exists'));
      }

      const district = await prisma.district.create({ data: req.body });

      await logAudit({
        userId: req.user.id,
        action: 'DISTRICT_CREATED',
        entityType: 'District',
        entityId: district.id,
        newValues: req.body,
        req,
      });

      return res.status(201).json(new ApiResponse(201, { district }, 'District created'));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id',
  authorizePermissions('hierarchy:write'),
  validate(updateDistrictSchema),
  async (req, res, next) => {
    try {
      if (req.user.roleCode !== 'SUPER_ADMIN') {
        return next(new ApiError(403, 'Only Super Admin can update districts'));
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid district ID'));
      }

      const existing = await prisma.district.findUnique({ where: { id } });
      if (!existing) {
        return next(new ApiError(404, 'District not found'));
      }

      const district = await prisma.district.update({
        where: { id },
        data: req.body,
      });

      await logAudit({
        userId: req.user.id,
        action: 'DISTRICT_UPDATED',
        entityType: 'District',
        entityId: id,
        oldValues: existing,
        newValues: req.body,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { district }, 'District updated'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
