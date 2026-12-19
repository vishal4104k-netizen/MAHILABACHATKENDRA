import { Router } from 'express';
import prisma from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiResponse } from '../utils/ApiResponse.js';

const router = Router();

router.get('/', async (_req, res) => {
  let databaseStatus = 'not_configured';

  if (env.databaseUrl) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseStatus = 'connected';
    } catch {
      databaseStatus = 'disconnected';
    }
  }

  res.status(200).json(
    new ApiResponse(
      200,
      {
        service: 'Gujarat Mahila Bachat Kendra Management System API',
        status: 'healthy',
        phase: 2,
        database: databaseStatus,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      },
      'Service is healthy'
    )
  );
});

export default router;
