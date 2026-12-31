import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');
const localDataDir = path.join(projectRoot, 'local-data');

process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = path.join(localDataDir, 'sms-platform.sqlite');
process.env.SERVE_STATIC_FRONTEND = 'true';
process.env.PORT = process.env.PORT || '3002';

await fs.mkdir(localDataDir, { recursive: true });

const { Op } = await import('sequelize');
const { env } = await import('./config/env.js');
const { initDatabase, sequelize, SmsGateway, SmsMessage } = await import('./models/index.js');
const { sendViaHttpProvider } = await import('./services/providerService.js');
const { setQueueAdapter } = await import('./services/queueService.js');
const { dispatchWebhook } = await import('./services/webhookService.js');
const { createApp } = await import('./app.js');

const gatewayChains = new Map();
const lastSentAt = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(Math.random() * (Math.max(min, max) - min + 1)) + min;

async function processLocalSms(gatewayId, messageId, initialDelayMs = 0) {
  if (initialDelayMs > 0) await sleep(initialDelayMs);
  const maxAttempts = env.queue.maxAttempts || 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const msg = await SmsMessage.findByPk(messageId);
    if (!msg) return;
    const gw = await SmsGateway.findByPk(gatewayId);
    if (!gw) {
      await msg.update({ status: 'failed', errorMessage: 'Gateway deleted' });
      return;
    }

    await msg.update({ status: 'processing', attempts: attempt, errorMessage: null });

    try {
      if (gw.dailyLimit > 0) {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const sentToday = await SmsMessage.count({
          where: { gatewayId: gw.id, direction: 'outbound', status: ['sent', 'delivered'], sentAt: { [Op.gte]: startOfDay } },
        });
        if (sentToday >= gw.dailyLimit) {
          const err = new Error(`Daily SMS limit (${gw.dailyLimit}) reached`);
          err.permanent = true;
          throw err;
        }
      }

      const last = lastSentAt.get(gw.id) || 0;
      const gap = rand(gw.minDelayMs || 1500, gw.maxDelayMs || 3000);
      if (last > 0 && Date.now() - last < gap) await sleep(gap - (Date.now() - last));

      const result = await sendViaHttpProvider(gw, msg);
      lastSentAt.set(gw.id, Date.now());
      const now = new Date();
      await msg.update({
        status: result.status || 'sent',
        providerMessageId: result.providerMessageId || null,
        sentAt: now,
        ...(result.status === 'delivered' ? { deliveredAt: now } : {}),
        errorMessage: null,
      });
      await gw.update({ status: 'ready', lastError: null });

      if (gw.webhookUrl) {
        await dispatchWebhook(gw, `sms.${result.status || 'sent'}`, {
          messageId: msg.id,
          providerMessageId: result.providerMessageId,
          recipientPhone: msg.recipientPhone,
        });
      }
      return;
    } catch (err) {
      const isLast = Boolean(err.permanent) || attempt >= maxAttempts;
      await msg.update({ status: isLast ? 'failed' : 'queued', errorMessage: err.message });
      if (isLast) {
        await gw.update({ lastError: err.message }).catch(() => {});
        return;
      }
      await sleep((env.queue.backoffDelayMs || 3000) * attempt);
    }
  }
}

setQueueAdapter({
  async enqueueProviderSmsJob({ gatewayId, messageId, delayMs = 0 }) {
    const key = Number(gatewayId);
    const jobId = `local-sms-${messageId}-${Date.now()}`;
    const prev = gatewayChains.get(key) || Promise.resolve();
    const next = prev.catch(() => {}).then(() => processLocalSms(key, messageId, delayMs));
    gatewayChains.set(key, next);
    return { jobId };
  },
});

async function startLocal() {
  await initDatabase({ seed: true });
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log('=======================================================');
    console.log('  SMS Platform (Local Test Mode) running!');
    console.log(`  Dashboard: http://localhost:${env.port}`);
    console.log(`  Send API : http://localhost:${env.port}/api/v1/send`);
    console.log(`  Admin    : ${env.seedAdmin.email} / ${env.seedAdmin.password}`);
    console.log('=======================================================');
  });

  const shutdown = () => {
    server.close(async () => {
      await sequelize.close().catch(() => {});
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startLocal().catch((err) => {
  console.error('[SMS Local] Fatal error:', err);
  process.exit(1);
});
