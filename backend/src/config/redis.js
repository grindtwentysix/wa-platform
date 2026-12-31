import Redis from 'ioredis';
import { env } from './env.js';

export const REDIS_CHANNELS = {
  DEVICE_CMD: 'wa:device:cmd',
  deviceEvents: (deviceId) => `wa:device:events:${deviceId}`,
};

export const REDIS_KEYS = {
  deviceQr: (deviceId) => `wa:device:qr:${deviceId}`,
  deviceStatus: (deviceId) => `wa:device:status:${deviceId}`,
};

export function getRedisOptions(extra = {}) {
  return {
    host: env.redis.host,
    port: env.redis.port,
    password: env.redis.password,
    db: env.redis.db,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...extra,
  };
}

export function createRedisClient(extra = {}) {
  const client = new Redis(getRedisOptions(extra));
  client.on('error', (err) => {
    if (env.nodeEnv !== 'test') {
      console.error('[Redis] connection error:', err.message);
    }
  });
  return client;
}

let sharedClient = null;
let sharedPub = null;

export function getRedisClient() {
  if (!sharedClient) {
    sharedClient = createRedisClient();
  }
  return sharedClient;
}

export function getPubClient() {
  if (!sharedPub) {
    sharedPub = createRedisClient();
  }
  return sharedPub;
}

export async function closeSharedRedis() {
  const tasks = [];
  if (sharedClient) {
    tasks.push(sharedClient.quit().catch(() => sharedClient.disconnect()));
    sharedClient = null;
  }
  if (sharedPub) {
    tasks.push(sharedPub.quit().catch(() => sharedPub.disconnect()));
    sharedPub = null;
  }
  await Promise.all(tasks);
}
