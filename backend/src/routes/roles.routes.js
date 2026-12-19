import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';

const router = Router();

router.get('/', authenticate, authorizePermissions('users:manage'), async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({
      orderBy: { id: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
      },
    });
    return res.status(200).json(new ApiResponse(200, { items: roles }));
  } catch (err) {
    return next(err);
  }
});

export default router;
