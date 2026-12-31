import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import {
  createRedisClient,
  getPubClient,
  getRedisClient,
  getRedisOptions,
  REDIS_CHANNELS,
  REDIS_KEYS,
} from '../config/redis.js';

export const SEND_QUEUE_NAME = 'wa-outbound-messages';

export function getDeviceQueueName(deviceId) {
  return `wa-device-${deviceId}`;
}

const deviceQueues = new Map();
let customAdapter = null;

export function setQueueAdapter(adapter) {
  customAdapter = adapter;
}

export function getDeviceQueue(deviceId) {
  const key = String(deviceId);
  if (!deviceQueues.has(key)) {
    const queue = new Queue(getDeviceQueueName(deviceId), {
      connection: getRedisOptions(),
      defaultJobOptions: {
        attempts: env.queue.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: env.queue.backoffDelayMs,
        },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
    deviceQueues.set(key, queue);
  }
  return deviceQueues.get(key);
}

export async function enqueueMessageJob({ deviceId, messageId, delayMs = 0 }) {
  if (customAdapter?.enqueueMessageJob) {
    return customAdapter.enqueueMessageJob({ deviceId, messageId, delayMs });
  }

  const queue = getDeviceQueue(deviceId);
  const job = await queue.add(
    'send-message',
    { deviceId, messageId },
    {
      jobId: `msg-${messageId}-${Date.now()}`,
      delay: Math.max(0, delayMs),
    },
  );

  // Notify worker to make sure a BullMQ Worker is attached to this device queue
  await publishDeviceCommand('ensure_worker', deviceId);
  return { jobId: String(job.id) };
}

export async function publishDeviceCommand(action, deviceId) {
  if (customAdapter?.publishDeviceCommand) {
    return customAdapter.publishDeviceCommand(action, deviceId);
  }

  const pub = getPubClient();
  await pub.publish(
    REDIS_CHANNELS.DEVICE_CMD,
    JSON.stringify({
      action,
      deviceId: Number(deviceId),
      timestamp: Date.now(),
    }),
  );
}

export async function getCachedDeviceQr(deviceId) {
  if (customAdapter?.getCachedDeviceQr) {
    return customAdapter.getCachedDeviceQr(deviceId);
  }
  const redis = getRedisClient();
  return redis.get(REDIS_KEYS.deviceQr(deviceId));
}

export async function getDeviceQueueCounts(deviceId) {
  if (customAdapter?.getDeviceQueueCounts) {
    return customAdapter.getDeviceQueueCounts(deviceId);
  }
  const queue = getDeviceQueue(deviceId);
  return queue.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed');
}

export async function subscribeDeviceEvents(deviceId, onEvent) {
  if (customAdapter?.subscribeDeviceEvents) {
    return customAdapter.subscribeDeviceEvents(Number(deviceId), onEvent);
  }
  const sub = createRedisClient();
  const channel = REDIS_CHANNELS.deviceEvents(deviceId);
  await sub.subscribe(channel);
  sub.on('message', (_ch, raw) => {
    try {
      onEvent(JSON.parse(raw));
    } catch {
      // ignore malformed events
    }
  });
  return () => {
    sub.unsubscribe(channel).catch(() => {});
    sub.quit().catch(() => sub.disconnect());
  };
}

export async function closeAllQueues() {
  const closes = [];
  for (const queue of deviceQueues.values()) {
    closes.push(queue.close().catch(() => {}));
  }
  deviceQueues.clear();
  await Promise.all(closes);
}
