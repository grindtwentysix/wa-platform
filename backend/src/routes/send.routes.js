import { Router } from 'express';
import { Message } from '../models/index.js';
import { authApiToken } from '../middleware/authApiToken.js';
import { sendApiRateLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../middleware/errorHandler.js';
import { normalizePhoneNumber } from '../services/phoneService.js';
import { enqueueMessageJob, getDeviceQueueCounts } from '../services/queueService.js';

const router = Router();
const VALID_MEDIA_TYPES = new Set(['text', 'image', 'document', 'video', 'audio']);

router.post('/send', authApiToken, sendApiRateLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const rawPhone = body.phone || body.to || body.recipient || body.number;
    const rawMessage = body.message ?? body.text ?? body.caption ?? '';
    const mediaUrl = body.mediaUrl || body.media_url || null;
    const requestedType = (body.mediaType || body.type || (mediaUrl ? 'document' : 'text')).toLowerCase();
    const filename = body.filename || body.fileName || null;
    const idempotencyKey = body.idempotencyKey || req.headers['idempotency-key'] || null;
    const delayMs = Math.max(0, Number(body.delayMs) || 0);

    const normalized = normalizePhoneNumber(String(rawPhone || ''));
    if (!normalized) {
      throw new AppError(
        'Invalid phone number. Provide an international number such as +94771234567 or 94771234567.',
        400,
        'INVALID_PHONE',
      );
    }

    if (!VALID_MEDIA_TYPES.has(requestedType)) {
      throw new AppError(
        `Invalid mediaType. Supported values: ${Array.from(VALID_MEDIA_TYPES).join(', ')}`,
        400,
        'INVALID_MEDIA_TYPE',
      );
    }

    if (!mediaUrl && !String(rawMessage).trim()) {
      throw new AppError('Either message text or mediaUrl is required', 400, 'VALIDATION_ERROR');
    }

    if (mediaUrl) {
      try {
        const parsed = new URL(mediaUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          throw new Error('Unsupported protocol');
        }
      } catch {
        throw new AppError('mediaUrl must be a valid http(s) URL', 400, 'INVALID_MEDIA_URL');
      }
    }

    if (idempotencyKey) {
      const existing = await Message.findOne({
        where: {
          deviceId: req.device.id,
          idempotencyKey: String(idempotencyKey).slice(0, 128),
        },
      });
      if (existing) {
        return res.status(200).json({
          success: true,
          deduplicated: true,
          messageId: existing.id,
          status: existing.status,
          deviceId: req.device.id,
        });
      }
    }

    const record = await Message.create({
      deviceId: req.device.id,
      apiTokenId: req.apiToken.id,
      direction: 'outbound',
      recipientPhone: normalized.digits,
      recipientJid: normalized.jid,
      messageType: mediaUrl ? (requestedType === 'text' ? 'document' : requestedType) : 'text',
      body: String(rawMessage || ''),
      mediaUrl: mediaUrl ? String(mediaUrl) : null,
      filename: filename ? String(filename).slice(0, 255) : null,
      idempotencyKey: idempotencyKey ? String(idempotencyKey).slice(0, 128) : null,
      status: 'queued',
      queuedAt: new Date(),
    });

    const { jobId } = await enqueueMessageJob({
      deviceId: req.device.id,
      messageId: record.id,
      delayMs,
    });

    await record.update({ jobId });

    return res.status(202).json({
      success: true,
      messageId: record.id,
      status: 'queued',
      deviceId: req.device.id,
      deviceStatus: req.device.status,
      jobId,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/messages/:id', authApiToken, async (req, res, next) => {
  try {
    const message = await Message.findOne({
      where: {
        id: req.params.id,
        deviceId: req.device.id,
      },
    });

    if (!message) {
      throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
    }

    res.json({
      success: true,
      message: {
        id: message.id,
        deviceId: message.deviceId,
        recipientPhone: message.recipientPhone,
        messageType: message.messageType,
        status: message.status,
        waMessageId: message.waMessageId,
        attempts: message.attempts,
        errorMessage: message.errorMessage,
        queuedAt: message.queuedAt,
        sentAt: message.sentAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/device/status', authApiToken, async (req, res, next) => {
  try {
    const queueCounts = await getDeviceQueueCounts(req.device.id).catch(() => null);
    res.json({
      success: true,
      device: {
        id: req.device.id,
        name: req.device.name,
        phoneNumber: req.device.phoneNumber,
        status: req.device.status,
        lastConnectedAt: req.device.lastConnectedAt,
      },
      queue: queueCounts,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
