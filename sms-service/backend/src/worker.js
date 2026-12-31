import { Worker, UnrecoverableError } from 'bullmq';
import { Op } from 'sequelize';
import { env } from './config/env.js';
import { closeSharedRedis, getRedisOptions } from './config/redis.js';
import { initDatabase, sequelize, SmsGateway, SmsMessage } from './models/index.js';
import { sendViaHttpProvider } from './services/providerService.js';
import { closeAllQueues, getGatewayQueueName } from './services/queueService.js';
import { dispatchWebhook } from './services/webhookService.js';

const activeWorkers = new Map();
const lastSentAt = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(Math.random() * (Math.max(min, max) - min + 1)) + min;

async function processSmsMessage(gatewayId, messageId, attempt = 1, maxAttempts = env.queue.maxAttempts) {
  const msg = await SmsMessage.findByPk(messageId);
  if (!msg) throw new UnrecoverableError('Message not found');
  const gw = await SmsGateway.findByPk(gatewayId);
  if (!gw) {
    await msg.update({ status: 'failed', errorMessage: 'Gateway deleted' });
    throw new UnrecoverableError('Gateway not found');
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
    if (last > 0 && Date.now() - last < gap) {
      await sleep(gap - (Date.now() - last));
    }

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
    return result;
  } catch (err) {
    const isLast = Boolean(err.permanent) || attempt >= maxAttempts;
    await msg.update({ status: isLast ? 'failed' : 'queued', errorMessage: err.message });
    if (isLast) await gw.update({ lastError: err.message }).catch(() => {});
    if (err.permanent) throw new UnrecoverableError(err.message);
    throw err;
  }
}

function attachWorker(gatewayId) {
  const key = String(gatewayId);
  if (activeWorkers.has(key)) return;
  const queueName = getGatewayQueueName(gatewayId);
  const worker = new Worker(
    queueName,
    async (job) => processSmsMessage(gatewayId, job.data.messageId, (job.attemptsMade || 0) + 1, job.opts.attempts || env.queue.maxAttempts),
    { connection: getRedisOptions(), concurrency: 1 },
  );
  worker.on('failed', (job, err) => console.warn(`[SMS Worker:${queueName}] Job ${job?.id} failed: ${err.message}`));
  activeWorkers.set(key, worker);
  console.log(`[SMS Worker] Attached sequential worker for ${queueName}`);
}

async function syncWorkers() {
  const gws = await SmsGateway.findAll({ where: { type: { [Op.ne]: 'android_sim' } } });
  for (const gw of gws) attachWorker(gw.id);
}

async function startWorker() {
  await initDatabase({ seed: false });
  await syncWorkers();
  const poll = setInterval(() => syncWorkers().catch(() => {}), 10000);
  console.log('[SMS Worker] Running provider queue workers');

  async function shutdown() {
    clearInterval(poll);
    for (const w of activeWorkers.values()) await w.close().catch(() => {});
    await closeAllQueues();
    await closeSharedRedis();
    await sequelize.close().catch(() => {});
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startWorker().catch((err) => {
  console.error('[SMS Worker] Fatal error:', err);
  process.exit(1);
});
