import { Router } from 'express';
import { SmsGateway, SmsMessage } from '../models/index.js';
import { authApiToken } from '../middleware/authApiToken.js';
import { apiSendRateLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../middleware/errorHandler.js';
import { calculateSmsSegments, normalizePhoneNumber } from '../services/phoneService.js';
import { enqueueProviderSmsJob } from '../services/queueService.js';
import { computeEffectiveStatus } from './gateway.routes.js';

const router = Router();

async function resolveTargetGateway(primaryGateway) {
  const status = computeEffectiveStatus(primaryGateway);
  if (primaryGateway.type === 'android_sim' && status === 'offline' && primaryGateway.fallbackGatewayId) {
    const fallback = await SmsGateway.findByPk(primaryGateway.fallbackGatewayId);
    if (fallback) {
      return { gateway: fallback, failoveredFrom: primaryGateway.id };
    }
  }
  return { gateway: primaryGateway, failoveredFrom: null };
}

router.post('/send', apiSendRateLimiter, authApiToken, async (req, res, next) => {
  try {
    const { phone, to, message, text, senderId, idempotencyKey, delayMs } = req.body || {};
    const rawPhone = phone || to;
    const rawMessage = message || text;

    const normalized = normalizePhoneNumber(rawPhone);
    if (!normalized) {
      throw new AppError('Valid phone number is required (e.g. +94751631755 or 0751631755)', 400, 'INVALID_PHONE');
    }
    if (!rawMessage || !String(rawMessage).trim()) {
      throw new AppError('SMS message body is required', 400, 'VALIDATION_ERROR');
    }

    const { gateway: targetGateway, failoveredFrom } = await resolveTargetGateway(req.gateway);

    if (idempotencyKey) {
      const existing = await SmsMessage.findOne({
        where: { gatewayId: targetGateway.id, idempotencyKey: String(idempotencyKey).trim() },
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          deduplicated: true,
          messageId: existing.id,
          status: existing.status,
          gatewayId: existing.gatewayId,
        });
      }
    }

    const bodyStr = String(rawMessage);
    const record = await SmsMessage.create({
      gatewayId: targetGateway.id,
      apiTokenId: req.apiToken.id,
      direction: 'outbound',
      recipientPhone: normalized.digits,
      senderId: senderId || targetGateway.senderId || null,
      body: bodyStr,
      segments: calculateSmsSegments(bodyStr),
      status: 'queued',
      idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null,
      queuedAt: new Date(),
    });

    let jobId = `android-pull-${record.id}`;
    if (targetGateway.type !== 'android_sim') {
      const enqueued = await enqueueProviderSmsJob({
        gatewayId: targetGateway.id,
        messageId: record.id,
        delayMs: Math.max(0, Number(delayMs) || 0),
      });
      jobId = enqueued.jobId;
    }

    await record.update({ jobId });

    res.status(202).json({
      success: true,
      messageId: record.id,
      status: 'queued',
      segments: record.segments,
      gatewayId: targetGateway.id,
      gatewayName: targetGateway.name,
      gatewayType: targetGateway.type,
      gatewayStatus: computeEffectiveStatus(targetGateway),
      ...(failoveredFrom ? { failoveredFrom } : {}),
      jobId,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/send-bulk', apiSendRateLimiter, authApiToken, async (req, res, next) => {
  try {
    const { recipients, message, senderId } = req.body || {};
    if (!Array.isArray(recipients) || recipients.length === 0 || recipients.length > 200) {
      throw new AppError('recipients must be an array of 1 to 200 phone numbers', 400, 'VALIDATION_ERROR');
    }
    if (!message || !String(message).trim()) {
      throw new AppError('SMS message body is required', 400, 'VALIDATION_ERROR');
    }

    const { gateway: targetGateway } = await resolveTargetGateway(req.gateway);
    const bodyStr = String(message);
    const segments = calculateSmsSegments(bodyStr);
    const queued = [];
    const rejected = [];

    for (const rawPhone of recipients) {
      const normalized = normalizePhoneNumber(rawPhone);
      if (!normalized) {
        rejected.push({ phone: rawPhone, reason: 'Invalid phone number' });
        continue;
      }
      const record = await SmsMessage.create({
        gatewayId: targetGateway.id,
        apiTokenId: req.apiToken.id,
        direction: 'outbound',
        recipientPhone: normalized.digits,
        senderId: senderId || targetGateway.senderId || null,
        body: bodyStr,
        segments,
        status: 'queued',
        queuedAt: new Date(),
      });
      let jobId = `android-pull-${record.id}`;
      if (targetGateway.type !== 'android_sim') {
        const enq = await enqueueProviderSmsJob({ gatewayId: targetGateway.id, messageId: record.id });
        jobId = enq.jobId;
      }
      await record.update({ jobId });
      queued.push({ messageId: record.id, phone: normalized.e164 });
    }

    res.status(202).json({
      success: true,
      gatewayId: targetGateway.id,
      queuedCount: queued.length,
      rejectedCount: rejected.length,
      queued,
      rejected,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/messages/:id', authApiToken, async (req, res, next) => {
  try {
    const msg = await SmsMessage.findOne({ where: { id: req.params.id } });
    if (!msg) throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');

    res.json({
      success: true,
      message: {
        id: msg.id,
        gatewayId: msg.gatewayId,
        recipientPhone: msg.recipientPhone,
        senderId: msg.senderId,
        segments: msg.segments,
        status: msg.status,
        providerMessageId: msg.providerMessageId,
        attempts: msg.attempts,
        errorMessage: msg.errorMessage,
        queuedAt: msg.queuedAt,
        sentAt: msg.sentAt,
        deliveredAt: msg.deliveredAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/gateway/status', authApiToken, (req, res) => {
  const gw = req.gateway;
  res.json({
    success: true,
    gateway: {
      id: gw.id,
      name: gw.name,
      type: gw.type,
      status: computeEffectiveStatus(gw),
      phoneNumber: gw.phoneNumber,
      senderId: gw.senderId,
      batteryLevel: gw.batteryLevel,
      carrierName: gw.carrierName,
      lastSeenAt: gw.lastSeenAt,
    },
  });
});

export default router;
