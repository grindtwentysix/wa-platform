import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { getRedisOptions } from '../config/redis.js';

export function getGatewayQueueName(gatewayId) {
  return `sms-gateway-${gatewayId}`;
}

const gatewayQueues = new Map();
let customAdapter = null;

export function setQueueAdapter(adapter) {
  customAdapter = adapter;
}

export function getGatewayQueue(gatewayId) {
  const key = String(gatewayId);
  if (!gatewayQueues.has(key)) {
    const queue = new Queue(getGatewayQueueName(gatewayId), {
      connection: getRedisOptions(),
      defaultJobOptions: {
        attempts: env.queue.maxAttempts,
        backoff: { type: 'exponential', delay: env.queue.backoffDelayMs },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
    gatewayQueues.set(key, queue);
  }
  return gatewayQueues.get(key);
}

export async function enqueueProviderSmsJob({ gatewayId, messageId, delayMs = 0 }) {
  if (customAdapter?.enqueueProviderSmsJob) {
    return customAdapter.enqueueProviderSmsJob({ gatewayId, messageId, delayMs });
  }
  const queue = getGatewayQueue(gatewayId);
  const job = await queue.add(
    'send-sms',
    { gatewayId, messageId },
    { jobId: `sms-${messageId}-${Date.now()}`, delay: Math.max(0, delayMs) },
  );
  return { jobId: String(job.id) };
}

export async function closeAllQueues() {
  const tasks = [];
  for (const q of gatewayQueues.values()) tasks.push(q.close().catch(() => {}));
  gatewayQueues.clear();
  await Promise.all(tasks);
}
