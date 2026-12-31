import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

// Single-process cloud mode (ideal for Hugging Face Spaces + TiDB Cloud MySQL)
process.env.SERVE_STATIC_FRONTEND = 'true';
process.env.PORT = process.env.PORT || '7860';

if (!process.env.DB_HOST || process.env.DB_DIALECT === 'sqlite') {
  const fallbackDir = process.env.DATA_DIR || path.join(projectRoot, 'local-data');
  await fs.mkdir(path.join(fallbackDir, 'sessions'), { recursive: true });
  process.env.DB_DIALECT = 'sqlite';
  process.env.DB_STORAGE = process.env.DB_STORAGE || path.join(fallbackDir, 'wa-platform.sqlite');
  process.env.SESSIONS_DIR = process.env.SESSIONS_DIR || path.join(fallbackDir, 'sessions');
  process.env.AUTH_STORE = process.env.AUTH_STORE || 'db';
} else {
  process.env.DB_DIALECT = 'mysql';
  process.env.AUTH_STORE = process.env.AUTH_STORE || 'db';
  if (process.env.DB_SSL === undefined) {
    process.env.DB_SSL = 'true';
  }
}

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => {
  const lo = Math.max(0, Number(min) || 0);
  const hi = Math.max(lo, Number(max) || lo);
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
};

const baileysManager = new BaileysManager({
  useDbAuth: process.env.AUTH_STORE === 'db',
  publishEvent: (deviceId, event) => eventBus.emit(`device:${deviceId}`, event),
  setCachedQr: (deviceId, qrDataUrl) => {
    if (qrDataUrl) qrCache.set(Number(deviceId), qrDataUrl);
    else qrCache.delete(Number(deviceId));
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
    throw new PermanentSendError(`Daily message limit (${device.dailyLimit}) reached for ${device.name}`);
  }
}

async function enforceAntiBanDelay(device) {
  const id = Number(device.id);
  const last = lastSentAtByDevice.get(id) || 0;
  const targetGap = rand(device.minDelayMs ?? env.queue.defaultMinDelayMs, device.maxDelayMs ?? env.queue.defaultMaxDelayMs);
  const elapsed = Date.now() - last;
  if (last > 0 && elapsed < targetGap) await sleep(targetGap - elapsed);
}

async function processJob(deviceId, messageId, initialDelayMs = 0) {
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
      const isLast = Boolean(err.permanent) || attempt >= maxAttempts;
      await msg.update({ status: isLast ? 'failed' : 'queued', errorMessage: err.message });
      if (isLast) return;
      await sleep((env.queue.backoffDelayMs || 3000) * attempt);
    }
  }
}

setQueueAdapter({
  async enqueueMessageJob({ deviceId, messageId, delayMs = 0 }) {
    const key = Number(deviceId);
    const jobId = `cloud-${messageId}-${Date.now()}`;
    const prev = deviceChains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => processJob(key, messageId, delayMs));
    deviceChains.set(key, next);
    return { jobId };
  },
  async publishDeviceCommand(action, deviceId) {
    const id = Number(deviceId);
    if (action === 'connect') {
      baileysManager.connectDevice(id).catch((err) => console.error(`[Cloud] connect failed (${id}):`, err.message));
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
    const name = `device:${Number(deviceId)}`;
    eventBus.on(name, onEvent);
    return () => eventBus.off(name, onEvent);
  },
});

let smsChild = null;
let shuttingDown = false;

function startEmbeddedSmsService() {
  if (process.env.ENABLE_SMS_GATEWAY !== 'true') return;
  const smsEntry = path.join(projectRoot, 'sms-service', 'backend', 'src', 'cloud.js');
  const smsPort = process.env.SMS_INTERNAL_PORT || '3002';

  const spawnSms = () => {
    if (shuttingDown) return;
    console.log(`[Cloud] Spawning embedded SMS Gateway on internal port ${smsPort}...`);
    smsChild = spawn(process.execPath, ['--max-old-space-size=192', smsEntry], {
      cwd: path.join(projectRoot, 'sms-service', 'backend'),
      stdio: 'inherit',
      env: {
        ...process.env,
        PORT: smsPort,
        SERVE_STATIC_FRONTEND: 'false',
        APP_NAME: 'SMS Platform',
        DB_NAME: process.env.SMS_DB_NAME || 'sms_platform',
        ADMIN_EMAIL: process.env.SMS_ADMIN_EMAIL || 'admin@smsplatform.local',
        ADMIN_PASSWORD: process.env.SMS_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || 'Admin@123456',
        JWT_SECRET: process.env.SMS_JWT_SECRET || process.env.JWT_SECRET,
        PUBLIC_URL: process.env.SMS_PUBLIC_URL || '',
      },
    });
    smsChild.on('exit', (code) => {
      if (!shuttingDown) {
        console.warn(`[Cloud] Embedded SMS Gateway exited (code ${code}), restarting in 3s...`);
        setTimeout(spawnSms, 3000);
      }
    });
  };
  spawnSms();
}

async function startCloud() {
  console.log(`[Cloud] Starting WA Platform (${process.env.DB_DIALECT}, auth=${process.env.AUTH_STORE})...`);
  await initDatabase({ seed: true });
  await baileysManager.restoreConnectedDevices();
  startEmbeddedSmsService();

  const app = createApp();
  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(`[Cloud] WA Platform listening on http://0.0.0.0:${env.port}`);
  });

  const shutdown = (sig) => {
    shuttingDown = true;
    console.log(`[Cloud] Received ${sig}, shutting down...`);
    if (smsChild) smsChild.kill('SIGTERM');
    server.close(async () => {
      await baileysManager.shutdown();
      await sequelize.close().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startCloud().catch((err) => {
  console.error('[Cloud] Fatal startup error:', err);
  process.exit(1);
});
