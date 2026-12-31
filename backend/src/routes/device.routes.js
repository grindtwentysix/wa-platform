import { Router } from 'express';
import { ApiToken, Device, Message } from '../models/index.js';
import { authJwt, authJwtSse } from '../middleware/authJwt.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateApiToken } from '../services/tokenService.js';
import { normalizePhoneNumber } from '../services/phoneService.js';
import {
  enqueueMessageJob,
  getCachedDeviceQr,
  publishDeviceCommand,
  subscribeDeviceEvents,
} from '../services/queueService.js';

const router = Router();

function serializeDevice(device) {
  return {
    id: device.id,
    userId: device.userId,
    name: device.name,
    description: device.description,
    phoneNumber: device.phoneNumber,
    jid: device.jid,
    status: device.status,
    lastError: device.lastError,
    minDelayMs: device.minDelayMs,
    maxDelayMs: device.maxDelayMs,
    dailyLimit: device.dailyLimit,
    webhookUrl: device.webhookUrl,
    hasWebhookSecret: Boolean(device.webhookSecret),
    lastConnectedAt: device.lastConnectedAt,
    createdAt: device.createdAt,
    updatedAt: device.updatedAt,
    ...(device.tokens
      ? {
          tokens: device.tokens.map((t) => ({
            id: t.id,
            name: t.name,
            tokenPrefix: t.tokenPrefix,
            isActive: t.isActive,
            lastUsedAt: t.lastUsedAt,
            revokedAt: t.revokedAt,
            createdAt: t.createdAt,
          })),
        }
      : {}),
  };
}

router.get('/', authJwt, async (_req, res, next) => {
  try {
    const devices = await Device.findAll({
      order: [['createdAt', 'DESC']],
      include: [
        {
          model: ApiToken,
          as: 'tokens',
          attributes: ['id', 'name', 'tokenPrefix', 'isActive', 'lastUsedAt', 'revokedAt', 'createdAt'],
        },
      ],
    });

    res.json({
      success: true,
      devices: devices.map(serializeDevice),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', authJwt, async (req, res, next) => {
  try {
    const {
      name,
      description,
      minDelayMs,
      maxDelayMs,
      dailyLimit,
      webhookUrl,
      webhookSecret,
      createDefaultToken = true,
    } = req.body || {};

    if (!name || !String(name).trim()) {
      throw new AppError('Device name is required', 400, 'VALIDATION_ERROR');
    }

    const minDelay = Math.max(250, Number(minDelayMs) || 1500);
    const maxDelay = Math.max(minDelay, Number(maxDelayMs) || 3500);

    const device = await Device.create({
      userId: req.user.id,
      name: String(name).trim(),
      description: description ? String(description).trim() : null,
      minDelayMs: minDelay,
      maxDelayMs: maxDelay,
      dailyLimit: Math.max(0, Number(dailyLimit) || 1000),
      webhookUrl: webhookUrl ? String(webhookUrl).trim() : null,
      webhookSecret: webhookSecret ? String(webhookSecret).trim() : null,
      status: 'disconnected',
    });

    let initialToken = null;
    if (createDefaultToken) {
      const generated = generateApiToken();
      await ApiToken.create({
        deviceId: device.id,
        name: 'Default Token',
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        isActive: true,
      });
      initialToken = generated.plainToken;
    }

    const reloaded = await Device.findByPk(device.id, {
      include: [{ model: ApiToken, as: 'tokens' }],
    });

    res.status(201).json({
      success: true,
      device: serializeDevice(reloaded),
      initialToken,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id, {
      include: [{ model: ApiToken, as: 'tokens', order: [['createdAt', 'DESC']] }],
    });
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const qrDataUrl = await getCachedDeviceQr(device.id).catch(() => null);

    res.json({
      success: true,
      device: serializeDevice(device),
      qrDataUrl,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const updates = {};
    const { name, description, minDelayMs, maxDelayMs, dailyLimit, webhookUrl, webhookSecret } = req.body || {};

    if (name !== undefined && String(name).trim()) updates.name = String(name).trim();
    if (description !== undefined) updates.description = description ? String(description).trim() : null;
    if (minDelayMs !== undefined) updates.minDelayMs = Math.max(250, Number(minDelayMs) || 1500);
    if (maxDelayMs !== undefined) {
      const baseMin = updates.minDelayMs ?? device.minDelayMs;
      updates.maxDelayMs = Math.max(baseMin, Number(maxDelayMs) || baseMin);
    }
    if (dailyLimit !== undefined) updates.dailyLimit = Math.max(0, Number(dailyLimit) || 0);
    if (webhookUrl !== undefined) updates.webhookUrl = webhookUrl ? String(webhookUrl).trim() : null;
    if (webhookSecret !== undefined) updates.webhookSecret = webhookSecret ? String(webhookSecret).trim() : null;

    await device.update(updates);
    res.json({
      success: true,
      device: serializeDevice(device),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await publishDeviceCommand('delete', device.id).catch(() => {});
    await device.destroy();

    res.json({
      success: true,
      message: 'Device deleted',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/connect', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await device.update({ status: 'connecting', lastError: null });
    await publishDeviceCommand('connect', device.id);

    res.json({
      success: true,
      status: 'connecting',
      message: 'Connection initiated. Listen to device events for QR code.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/disconnect', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await publishDeviceCommand('disconnect', device.id);
    res.json({
      success: true,
      message: 'Disconnect command sent',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/logout', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await publishDeviceCommand('logout', device.id);
    res.json({
      success: true,
      message: 'Logout command sent and WhatsApp session will be cleared',
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/events', authJwtSse, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendSse = (payload) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const cachedQr = await getCachedDeviceQr(device.id).catch(() => null);
    sendSse({
      type: cachedQr ? 'qr' : 'status',
      deviceId: device.id,
      status: device.status,
      phoneNumber: device.phoneNumber,
      jid: device.jid,
      qrDataUrl: cachedQr || undefined,
      error: device.lastError || undefined,
    });

    const unsubscribe = await subscribeDeviceEvents(device.id, (parsed) => {
      sendSse(parsed);
    });

    const heartbeat = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe?.();
      res.end();
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/test-send', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.id);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const { phone, message } = req.body || {};
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) {
      throw new AppError('Valid international phone number is required (e.g., 94771234567)', 400, 'INVALID_PHONE');
    }
    if (!message || !String(message).trim()) {
      throw new AppError('Message text is required', 400, 'VALIDATION_ERROR');
    }

    const record = await Message.create({
      deviceId: device.id,
      direction: 'outbound',
      recipientPhone: normalized.digits,
      recipientJid: normalized.jid,
      messageType: 'text',
      body: String(message),
      status: 'queued',
      queuedAt: new Date(),
    });

    const { jobId } = await enqueueMessageJob({
      deviceId: device.id,
      messageId: record.id,
    });

    await record.update({ jobId });

    res.status(202).json({
      success: true,
      messageId: record.id,
      status: 'queued',
      jobId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
