import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiResponse } from '../utils/ApiResponse.js';

const router = Router();

router.get('/districts', async (_req, res, next) => {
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

router.get('/talukas', async (req, res, next) => {
  try {
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;
    const items = await prisma.taluka.findMany({
      where: { isActive: true, ...(districtId ? { districtId } : {}) },
      orderBy: { name: 'asc' },
      select: { id: true, districtId: true, code: true, name: true, nameGu: true, nameHi: true },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/villages', async (req, res, next) => {
  try {
    const talukaId = req.query.talukaId ? Number(req.query.talukaId) : null;
    const items = await prisma.village.findMany({
      where: { isActive: true, ...(talukaId ? { talukaId } : {}) },
      orderBy: { name: 'asc' },
      select: { id: true, talukaId: true, code: true, name: true, nameGu: true, nameHi: true },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.get('/groups', async (req, res, next) => {
  try {
    const villageId = req.query.villageId ? Number(req.query.villageId) : null;
    const items = await prisma.group.findMany({
      where: { status: 'ACTIVE', ...(villageId ? { villageId } : {}) },
      orderBy: { name: 'asc' },
      select: { id: true, villageId: true, groupCode: true, name: true },
    });
    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

export default router;
