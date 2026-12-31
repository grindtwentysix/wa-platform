import { Worker, UnrecoverableError } from 'bullmq';
import { Op } from 'sequelize';
import { env } from './config/env.js';
import {
  closeSharedRedis,
  createRedisClient,
  getRedisOptions,
  REDIS_CHANNELS,
} from './config/redis.js';
import { Device, initDatabase, Message, sequelize } from './models/index.js';
import { BaileysManager, PermanentSendError } from './services/baileysManager.js';
import { closeAllQueues, getDeviceQueueName } from './services/queueService.js';
import { dispatchWebhook } from './services/webhookService.js';

const activeWorkers = new Map();
const lastSentAtByDevice = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min, max) {
  const low = Math.max(0, Number(min) || 0);
  const high = Math.max(low, Number(max) || low);
  return Math.floor(Math.random() * (high - low + 1)) + low;
}

const baileysManager = new BaileysManager({
  onDeviceConnected: (deviceId) => {
    ensureDeviceWorker(deviceId);
  },
});

async function enforceAntiBanDelay(device) {
  const deviceId = Number(device.id);
  const lastSent = lastSentAtByDevice.get(deviceId) || 0;
  const targetGap = randomBetween(
    device.minDelayMs ?? env.queue.defaultMinDelayMs,
    device.maxDelayMs ?? env.queue.defaultMaxDelayMs,
  );
  const elapsed = Date.now() - lastSent;
  if (lastSent > 0 && elapsed < targetGap) {
    await sleep(targetGap - elapsed);
  }
}

async function checkDailyLimit(device) {
  if (!device.dailyLimit || device.dailyLimit <= 0) return;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const sentToday = await Message.count({
    where: {
      deviceId: device.id,
      direction: 'outbound',
      status: ['sent', 'delivered', 'read'],
      sentAt: { [Op.gte]: startOfDay },
    },
  });

  if (sentToday >= device.dailyLimit) {
    throw new PermanentSendError(`Daily message limit (${device.dailyLimit}) reached for device ${device.name}`);
  }
}

function ensureDeviceWorker(deviceId) {
  const key = String(deviceId);
  if (activeWorkers.has(key)) {
    return activeWorkers.get(key);
  }

  const queueName = getDeviceQueueName(deviceId);
  const worker = new Worker(
    queueName,
    async (job) => {
      const { messageId } = job.data;
      const msg = await Message.findByPk(messageId);
      if (!msg) {
        throw new UnrecoverableError(`Message ${messageId} not found`);
      }

      const device = await Device.findByPk(deviceId);
      if (!device) {
        await msg.update({ status: 'failed', errorMessage: 'Device deleted' });
        throw new UnrecoverableError(`Device ${deviceId} not found`);
      }

      await msg.update({
        status: 'processing',
        attempts: (job.attemptsMade || 0) + 1,
        errorMessage: null,
      });

      try {
        await checkDailyLimit(device);
        await enforceAntiBanDelay(device);

        const result = await baileysManager.sendMessage(deviceId, msg);
        lastSentAtByDevice.set(Number(deviceId), Date.now());

        await msg.update({
          status: 'sent',
          waMessageId: result.waMessageId,
          recipientJid: result.recipientJid,
          sentAt: new Date(),
          errorMessage: null,
        });

        if (device.webhookUrl) {
          await dispatchWebhook(device, 'message.sent', {
            messageId: msg.id,
            waMessageId: result.waMessageId,
            recipientPhone: msg.recipientPhone,
          });
        }

        return result;
      } catch (err) {
        const isPermanent = Boolean(err.permanent);
        const maxAttempts = job.opts.attempts || env.queue.maxAttempts;
        const isLastAttempt = isPermanent || job.attemptsMade + 1 >= maxAttempts;

        await msg.update({
          status: isLastAttempt ? 'failed' : 'queued',
          errorMessage: err.message,
        });

        if (isPermanent) {
          throw new UnrecoverableError(err.message);
        }
        throw err;
      }
    },
    {
      connection: getRedisOptions(),
      concurrency: 1,
    },
  );

  worker.on('failed', (job, err) => {
    console.warn(`[Worker:${queueName}] Job ${job?.id} failed: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error(`[Worker:${queueName}] Worker error:`, err.message);
  });

  activeWorkers.set(key, worker);
  console.log(`[Worker] Attached sequential BullMQ worker for ${queueName}`);
  return worker;
}

async function stopDeviceWorker(deviceId) {
  const key = String(deviceId);
  const worker = activeWorkers.get(key);
  if (worker) {
    await worker.close().catch(() => {});
    activeWorkers.delete(key);
  }
}

async function startWorker() {
  console.log('[Worker] Initializing database...');
  await initDatabase({ seed: true });

  // Attach BullMQ workers for all existing devices
  const allDevices = await Device.findAll({ attributes: ['id'] });
  for (const dev of allDevices) {
    ensureDeviceWorker(dev.id);
  }

  // Subscribe to device lifecycle commands from the Express API
  const sub = createRedisClient();
  await sub.subscribe(REDIS_CHANNELS.DEVICE_CMD);
  sub.on('message', async (_channel, raw) => {
    try {
      const cmd = JSON.parse(raw);
      const { action, deviceId } = cmd;
      if (!deviceId) return;

      console.log(`[Worker] Received command: ${action} for device ${deviceId}`);
      if (action === 'connect') {
        ensureDeviceWorker(deviceId);
        await baileysManager.connectDevice(deviceId);
      } else if (action === 'disconnect') {
        await baileysManager.disconnectDevice(deviceId, { clearSession: false, status: 'disconnected' });
      } else if (action === 'logout') {
        await baileysManager.disconnectDevice(deviceId, { clearSession: true, status: 'logged_out' });
      } else if (action === 'delete') {
        await baileysManager.disconnectDevice(deviceId, { clearSession: true, status: 'disconnected' });
        await stopDeviceWorker(deviceId);
      } else if (action === 'ensure_worker') {
        ensureDeviceWorker(deviceId);
      }
    } catch (err) {
      console.error('[Worker] Error handling Redis command:', err);
    }
  });

  await baileysManager.restoreConnectedDevices();
  console.log('[Worker] Baileys + BullMQ worker ready.');

  async function gracefulShutdown(signal) {
    console.log(`[Worker] Shutting down (${signal})...`);
    await sub.quit().catch(() => sub.disconnect());
    await baileysManager.shutdown();
    for (const worker of activeWorkers.values()) {
      await worker.close().catch(() => {});
    }
    activeWorkers.clear();
    await closeAllQueues();
    await closeSharedRedis();
    await sequelize.close().catch(() => {});
    process.exit(0);
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});
