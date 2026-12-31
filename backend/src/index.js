import { env } from './config/env.js';
import { closeSharedRedis } from './config/redis.js';
import { initDatabase, sequelize } from './models/index.js';
import { closeAllQueues } from './services/queueService.js';
import { createApp } from './app.js';

async function startServer() {
  console.log('[API] Connecting to database...');
  await initDatabase({ seed: true });

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[API] WA Platform API listening on port ${env.port} (${env.nodeEnv})`);
  });

  async function gracefulShutdown(signal) {
    console.log(`[API] Received ${signal}, shutting down...`);
    server.close(async () => {
      await closeAllQueues();
      await closeSharedRedis();
      await sequelize.close().catch(() => {});
      process.exit(0);
    });
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[API] Fatal startup error:', err);
  process.exit(1);
});
