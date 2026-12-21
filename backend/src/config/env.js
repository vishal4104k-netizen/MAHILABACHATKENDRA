import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'test' ? 'test-jwt-secret-key-min-32-chars-long' : '');

if (!jwtSecret && nodeEnv === 'production') {
  throw new Error('JWT_SECRET must be set in production environment');
}

const rawCorsOrigin =
  process.env.CORS_ORIGIN || process.env.FRONTEND_URL || 'http://localhost:5173';

const corsOrigins = rawCorsOrigin
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const databaseUrl = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '');

export const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  corsOrigin: corsOrigins[0] || 'http://localhost:5173',
  corsOrigins,
  databaseUrl,
  jwtSecret: jwtSecret || 'dev-only-jwt-secret-change-in-env-min-32-chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
};
