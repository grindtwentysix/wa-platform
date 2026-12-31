import Redis from 'ioredis';
import { env } from './env.js';

export function getRedisOptions() {
  return {
    host: env.redis.host,
    port: env.redis.port,
    password: env.redis.password || undefined,
    db: env.redis.db,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}

let sharedClient = null;

export function getRedisClient() {
  if (!sharedClient) {
    sharedClient = new Redis(getRedisOptions());
    sharedClient.on('error', (err) => console.error('[Redis] Error:', err.message));
  }
  return sharedClient;
}

export async function closeSharedRedis() {
  if (sharedClient) {
    await sharedClient.quit().catch(() => sharedClient.disconnect());
    sharedClient = null;
  }
}
