import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');
const localDataDir = path.join(projectRoot, 'local-data');

// Configure standalone local test environment BEFORE importing app/models/env
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = path.join(localDataDir, 'wa-platform.sqlite');
process.env.SESSIONS_DIR = path.join(localDataDir, 'sessions');
process.env.SERVE_STATIC_FRONTEND = 'true';
process.env.PORT = process.env.PORT || '3001';

await fs.mkdir(path.join(localDataDir, 'sessions'), { recursive: true });

const { Op } = await import('sequelize');
const { env } = await import('./config/env.js');
const { Device, initDatabase, Message, sequelize } = await import('./models/index.js');
const { BaileysManager, PermanentSendError } = await import('./services/baileysManager.js');
const { setQueueAdapter } = await import('./services/queueService.js');
const { dispatchWebhook } = await import('./services/webhookService.js');
const { createApp } = await import('./app.js');

const eventBus = new EventEmitter();
eventBus.setMaxListeners(100);
const qrCache = new Map();
const deviceChains = new Map();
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
  publishEvent: (deviceId, event) => {
    eventBus.emit(`device:${deviceId}`, event);
  },
  setCachedQr: (deviceId, qrDataUrl) => {
    if (qrDataUrl) {
      qrCache.set(Number(deviceId), qrDataUrl);
    } else {
      qrCache.delete(Number(deviceId));
    }
  },
});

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
    throw new PermanentSendError(`Daily limit (${device.dailyLimit}) reached for ${device.name}`);
  }
}

async function enforceAntiBanDelay(device) {
  const id = Number(device.id);
  const last = lastSentAtByDevice.get(id) || 0;
  const targetGap = randomBetween(
    device.minDelayMs ?? env.queue.defaultMinDelayMs,
    device.maxDelayMs ?? env.queue.defaultMaxDelayMs,
  );
  const elapsed = Date.now() - last;
  if (last > 0 && elapsed < targetGap) {
    await sleep(targetGap - elapsed);
  }
}

async function processLocalJob(deviceId, messageId, initialDelayMs = 0) {
  if (initialDelayMs > 0) await sleep(initialDelayMs);

  const maxAttempts = env.queue.maxAttempts || 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const msg = await Message.findByPk(messageId);
    if (!msg) return;
    const device = await Device.findByPk(deviceId);
    if (!device) {
      await msg.update({ status: 'failed', errorMessage: 'Device deleted' });
      return;
    }

    await msg.update({ status: 'processing', attempts: attempt, errorMessage: null });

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
      return;
    } catch (err) {
      const isPermanent = Boolean(err.permanent);
      const isLast = isPermanent || attempt >= maxAttempts;
      await msg.update({
        status: isLast ? 'failed' : 'queued',
        errorMessage: err.message,
      });
      if (isLast) return;
      await sleep((env.queue.backoffDelayMs || 3000) * attempt);
    }
  }
}

setQueueAdapter({
  async enqueueMessageJob({ deviceId, messageId, delayMs = 0 }) {
    const key = Number(deviceId);
    const jobId = `local-${messageId}-${Date.now()}`;
    const prev = deviceChains.get(key) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(() => processLocalJob(key, messageId, delayMs));
    deviceChains.set(key, next);
    return { jobId };
  },

  async publishDeviceCommand(action, deviceId) {
    const id = Number(deviceId);
    if (action === 'connect') {
      baileysManager.connectDevice(id).catch((err) => {
        console.error(`[Local] connect failed for device ${id}:`, err.message);
      });
    } else if (action === 'disconnect') {
      await baileysManager.disconnectDevice(id, { clearSession: false, status: 'disconnected' });
    } else if (action === 'logout' || action === 'delete') {
      await baileysManager.disconnectDevice(id, { clearSession: true, status: 'logged_out' });
    }
  },

  async getCachedDeviceQr(deviceId) {
    return qrCache.get(Number(deviceId)) || null;
  },

  async getDeviceQueueCounts() {
    return { waiting: 0, active: 0, delayed: 0, completed: 0, failed: 0 };
  },

  async subscribeDeviceEvents(deviceId, onEvent) {
    const eventName = `device:${Number(deviceId)}`;
    eventBus.on(eventName, onEvent);
    return () => eventBus.off(eventName, onEvent);
  },
});

async function startLocal() {
  console.log('[Local] Initializing SQLite database at:', process.env.DB_STORAGE);
  await initDatabase({ seed: true });
  await baileysManager.restoreConnectedDevices();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log('=======================================================');
    console.log(`  WA Platform (Local Test Mode) running!`);
    console.log(`  Dashboard: http://localhost:${env.port}`);
    console.log(`  Send API : http://localhost:${env.port}/api/v1/send`);
    console.log(`  Admin    : ${env.seedAdmin.email} / ${env.seedAdmin.password}`);
    console.log('=======================================================');
  });

  async function shutdown(sig) {
    console.log(`[Local] Received ${sig}, shutting down...`);
    server.close(async () => {
      await baileysManager.shutdown();
      await sequelize.close().catch(() => {});
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startLocal().catch((err) => {
  console.error('[Local] Fatal error:', err);
  process.exit(1);
});
