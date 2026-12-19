import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, () => {
  console.log(`GMBK Backend running on http://localhost:${env.port} (${env.nodeEnv})`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    process.exit(0);
  });
});
