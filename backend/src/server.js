import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, () => {
  const hostLabel = env.nodeEnv === 'production' ? `port ${env.port}` : `http://localhost:${env.port}`;
  console.log(`GMBK Backend running on ${hostLabel} (${env.nodeEnv})`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    process.exit(0);
  });
});
