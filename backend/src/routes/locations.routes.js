import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { importGujaratCsvContent } from '../services/geoImportService.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';

const router = Router();

router.get('/districts', async (req, res, next) => {
  try {
    const items = await prisma.district.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, nameGu: true, nameHi: true },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/districts/search', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 35));

    const items = await prisma.district.findMany({
      where: {
        isActive: true,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { nameGu: { contains: q, mode: 'insensitive' } },
                { code: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take: limit,
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, nameGu: true, nameHi: true },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/districts/:districtId/talukas', async (req, res, next) => {
  try {
    const districtId = Number(req.params.districtId);
    if (!Number.isInteger(districtId) || districtId <= 0) {
      return next(new ApiError(400, 'Invalid districtId'));
    }

    const items = await prisma.taluka.findMany({
      where: { districtId, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, districtId: true, code: true, name: true, nameGu: true, nameHi: true },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/talukas/search', async (req, res, next) => {
  try {
    const districtId = Number(req.query.districtId);
    if (!Number.isInteger(districtId) || districtId <= 0) {
      return next(new ApiError(400, 'districtId is required'));
    }
    const q = (req.query.q || '').toString().trim();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 35));

    const items = await prisma.taluka.findMany({
      where: {
        districtId,
        isActive: true,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { nameGu: { contains: q, mode: 'insensitive' } },
                { code: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take: limit,
      orderBy: { name: 'asc' },
      select: { id: true, districtId: true, code: true, name: true, nameGu: true, nameHi: true },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/talukas/:talukaId/villages', async (req, res, next) => {
  try {
    const talukaId = Number(req.params.talukaId);
    if (!Number.isInteger(talukaId) || talukaId <= 0) {
      return next(new ApiError(400, 'Invalid talukaId'));
    }
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const [total, items] = await Promise.all([
      prisma.village.count({ where: { talukaId, isActive: true } }),
      prisma.village.findMany({
        where: { talukaId, isActive: true },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        select: { id: true, talukaId: true, code: true, name: true, nameGu: true, nameHi: true },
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

router.get('/villages/search', async (req, res, next) => {
  try {
    const talukaId = Number(req.query.talukaId);
    if (!Number.isInteger(talukaId) || talukaId <= 0) {
      return next(new ApiError(400, 'talukaId is required'));
    }
    const q = (req.query.q || '').toString().trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));

    const where = {
      talukaId,
      isActive: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { nameGu: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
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
        select: { id: true, talukaId: true, code: true, name: true, nameGu: true, nameHi: true },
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

router.get('/villages/:villageId/groups', async (req, res, next) => {
  try {
    const villageId = Number(req.params.villageId);
    if (!Number.isInteger(villageId) || villageId <= 0) {
      return next(new ApiError(400, 'Invalid villageId'));
    }

    const items = await prisma.group.findMany({
      where: { villageId, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: { id: true, villageId: true, groupCode: true, name: true, status: true },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/groups/search', async (req, res, next) => {
  try {
    const villageId = Number(req.query.villageId);
    if (!Number.isInteger(villageId) || villageId <= 0) {
      return next(new ApiError(400, 'villageId is required'));
    }
    const q = (req.query.q || '').toString().trim();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));

    const items = await prisma.group.findMany({
      where: {
        villageId,
        status: 'ACTIVE',
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { groupCode: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take: limit,
      orderBy: { name: 'asc' },
      select: { id: true, villageId: true, groupCode: true, name: true, status: true },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

const importCsvSchema = z.object({
  csvContent: z.string().min(10, 'CSV content is required'),
});

router.post(
  '/import-csv',
  authenticate,
  authorizePermissions('hierarchy:write'),
  validate(importCsvSchema),
  async (req, res, next) => {
    try {
      if (req.user.roleCode !== 'SUPER_ADMIN') {
        return next(new ApiError(403, 'Only Super Admin can bulk import geographic master data'));
      }
      const summary = await importGujaratCsvContent(req.body.csvContent);

      await logAudit({
        userId: req.user.id,
        action: 'GEOGRAPHY_CSV_IMPORTED',
        entityType: 'GeographyMaster',
        newValues: summary,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { summary }, 'Geographic data imported'));
    } catch (err) {
      return next(new ApiError(400, err.message));
    }
  }
);

export default router;
