import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'test' ? 'test-jwt-secret-key-min-32-chars-long' : '');

if (!jwtSecret && nodeEnv === 'production') {
  throw new Error('JWT_SECRET must be set in production environment');
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: jwtSecret || 'dev-only-jwt-secret-change-in-env-min-32-chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
};
