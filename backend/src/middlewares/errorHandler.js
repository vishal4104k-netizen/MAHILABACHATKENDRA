import { env } from '../config/env.js';

export function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : 'Internal Server Error';

  // Map common Prisma errors cleanly without leaking internal schema details
  if (err.code === 'P2002') {
    statusCode = 409;
    message = 'Duplicate record violates a unique constraint';
  } else if (err.code === 'P2025') {
    statusCode = 404;
    message = 'Requested record not found';
  } else if (err.code === 'P2003') {
    statusCode = 400;
    message = 'Invalid reference to a related record';
  }

  const payload = {
    success: false,
    statusCode,
    message,
    ...(err.details ? { details: err.details } : {}),
    ...(env.nodeEnv === 'development' && !err.isOperational && !err.code
      ? { stack: err.stack }
      : {}),
  };

  res.status(statusCode).json(payload);
}
