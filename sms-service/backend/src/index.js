import { env } from './config/env.js';
import { closeSharedRedis } from './config/redis.js';
import { initDatabase, sequelize } from './models/index.js';
import { closeAllQueues } from './services/queueService.js';
import { createApp } from './app.js';

async function startServer() {
  await initDatabase({ seed: true });
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[SMS API] Listening on port ${env.port} (${env.nodeEnv})`);
  });

  async function shutdown(sig) {
    console.log(`[SMS API] Received ${sig}, shutting down...`);
    server.close(async () => {
      await closeAllQueues();
      await closeSharedRedis();
      await sequelize.close().catch(() => {});
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[SMS API] Fatal error:', err);
  process.exit(1);
});
