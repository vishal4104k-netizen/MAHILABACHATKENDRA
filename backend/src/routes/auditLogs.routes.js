import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';

const router = Router();
router.use(authenticate);
router.use(authorizePermissions('audit:read'));

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const entityType = req.query.entityType ? String(req.query.entityType) : null;

    const where = {
      ...(entityType ? { entityType } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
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

export default router;
