import { Router } from 'express';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { ApiToken, SmsGateway, SmsMessage } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateAgentKey, generateApiToken } from '../services/tokenService.js';
import { calculateSmsSegments, normalizePhoneNumber } from '../services/phoneService.js';
import { enqueueProviderSmsJob } from '../services/queueService.js';

const router = Router();

export function computeEffectiveStatus(gw) {
  if (gw.type !== 'android_sim') return gw.status === 'error' ? 'error' : 'ready';
  if (!gw.lastSeenAt) return 'offline';
  const ageMs = Date.now() - new Date(gw.lastSeenAt).getTime();
  return ageMs <= env.agentOfflineTimeoutMs ? 'online' : 'offline';
}

export function serializeGateway(gw) {
  let configPreview = {};
  if (gw.configJson) {
    try {
      const parsed = JSON.parse(gw.configJson);
      for (const [k, v] of Object.entries(parsed)) {
        if (/key|token|secret|pass|esmsqk/i.test(k) && typeof v === 'string' && v.length > 6) {
          configPreview[k] = `${v.slice(0, 4)}••••${v.slice(-3)}`;
        } else {
          configPreview[k] = v;
        }
      }
    } catch {
      configPreview = {};
    }
  }

  return {
    id: gw.id,
    userId: gw.userId,
    name: gw.name,
    description: gw.description,
    type: gw.type,
    status: computeEffectiveStatus(gw),
    phoneNumber: gw.phoneNumber,
    senderId: gw.senderId,
    simSlot: gw.simSlot,
    agentKeyPrefix: gw.agentKeyPrefix,
    config: configPreview,
    batteryLevel: gw.batteryLevel,
    carrierName: gw.carrierName,
    deviceModel: gw.deviceModel,
    lastSeenAt: gw.lastSeenAt,
    lastError: gw.lastError,
    minDelayMs: gw.minDelayMs,
    maxDelayMs: gw.maxDelayMs,
    dailyLimit: gw.dailyLimit,
    fallbackGatewayId: gw.fallbackGatewayId,
    webhookUrl: gw.webhookUrl,
    hasWebhookSecret: Boolean(gw.webhookSecret),
    createdAt: gw.createdAt,
    updatedAt: gw.updatedAt,
    ...(gw.tokens
      ? {
          tokens: gw.tokens.map((t) => ({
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

function getBaseUrl(req) {
  if (env.publicUrl) return env.publicUrl;
  return `${req.protocol}://${req.get('host')}`;
}

router.get('/', authJwt, async (_req, res, next) => {
  try {
    const gateways = await SmsGateway.findAll({
      order: [['createdAt', 'DESC']],
      include: [
        {
          model: ApiToken,
          as: 'tokens',
          attributes: ['id', 'name', 'tokenPrefix', 'isActive', 'lastUsedAt', 'revokedAt', 'createdAt'],
        },
      ],
    });
    res.json({ success: true, gateways: gateways.map(serializeGateway) });
  } catch (err) {
    next(err);
  }
});

router.post('/', authJwt, async (req, res, next) => {
  try {
    const {
      name,
      description,
      type = 'android_sim',
      phoneNumber,
      senderId,
      simSlot = 0,
      config = {},
      minDelayMs,
      maxDelayMs,
      dailyLimit,
      fallbackGatewayId,
      webhookUrl,
      webhookSecret,
      createDefaultToken = true,
    } = req.body || {};

    if (!name || !String(name).trim()) {
      throw new AppError('Gateway name is required', 400, 'VALIDATION_ERROR');
    }

    const allowedTypes = ['android_sim', 'notify_lk', 'text_lk', 'dialog_esms', 'twilio', 'http_custom', 'mock'];
    if (!allowedTypes.includes(type)) {
      throw new AppError(`Invalid gateway type. Allowed: ${allowedTypes.join(', ')}`, 400, 'VALIDATION_ERROR');
    }

    const minDelay = Math.max(250, Number(minDelayMs) || env.queue.defaultMinDelayMs);
    const maxDelay = Math.max(minDelay, Number(maxDelayMs) || env.queue.defaultMaxDelayMs);

    let plainAgentKey = null;
    let agentKeyPrefix = null;
    let agentKeyHash = null;
    if (type === 'android_sim') {
      const gen = generateAgentKey();
      plainAgentKey = gen.plainKey;
      agentKeyPrefix = gen.keyPrefix;
      agentKeyHash = gen.keyHash;
    }

    const gateway = await SmsGateway.create({
      userId: req.user.id,
      name: String(name).trim(),
      description: description ? String(description).trim() : null,
      type,
      status: type === 'android_sim' ? 'offline' : 'ready',
      phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
      senderId: senderId ? String(senderId).trim() : null,
      simSlot: Number(simSlot) || 0,
      agentKeyPrefix,
      agentKeyHash,
      configJson: Object.keys(config || {}).length ? JSON.stringify(config) : null,
      minDelayMs: minDelay,
      maxDelayMs: maxDelay,
      dailyLimit: Math.max(0, Number(dailyLimit) || 500),
      fallbackGatewayId: fallbackGatewayId ? Number(fallbackGatewayId) : null,
      webhookUrl: webhookUrl ? String(webhookUrl).trim() : null,
      webhookSecret: webhookSecret ? String(webhookSecret).trim() : null,
    });

    let initialToken = null;
    if (createDefaultToken) {
      const generated = generateApiToken();
      await ApiToken.create({
        gatewayId: gateway.id,
        name: 'Default Token',
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        isActive: true,
      });
      initialToken = generated.plainToken;
    }

    let pairing = null;
    if (plainAgentKey) {
      const baseUrl = getBaseUrl(req);
      const pairPayload = JSON.stringify({
        serverUrl: baseUrl,
        gatewayId: gateway.id,
        gatewayName: gateway.name,
        agentKey: plainAgentKey,
        simSlot: gateway.simSlot,
      });
      const qrDataUrl = await QRCode.toDataURL(pairPayload, { width: 280, margin: 2 });
      pairing = {
        agentKey: plainAgentKey,
        qrDataUrl,
        termuxCommand: `curl -s "${baseUrl}/api/agent/termux.sh?key=${plainAgentKey}" | bash`,
      };
    }

    const reloaded = await SmsGateway.findByPk(gateway.id, { include: [{ model: ApiToken, as: 'tokens' }] });
    res.status(201).json({
      success: true,
      gateway: serializeGateway(reloaded),
      initialToken,
      pairing,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', authJwt, async (req, res, next) => {
  try {
    const gateway = await SmsGateway.findByPk(req.params.id);
    if (!gateway) throw new AppError('Gateway not found', 404, 'GATEWAY_NOT_FOUND');

    const updates = {};
    const { name, description, phoneNumber, senderId, simSlot, config, minDelayMs, maxDelayMs, dailyLimit, fallbackGatewayId, webhookUrl, webhookSecret } = req.body || {};

    if (name !== undefined && String(name).trim()) updates.name = String(name).trim();
    if (description !== undefined) updates.description = description ? String(description).trim() : null;
    if (phoneNumber !== undefined) updates.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
    if (senderId !== undefined) updates.senderId = senderId ? String(senderId).trim() : null;
    if (simSlot !== undefined) updates.simSlot = Number(simSlot) || 0;
    if (config !== undefined && typeof config === 'object') {
      const existing = gateway.configJson ? JSON.parse(gateway.configJson) : {};
      updates.configJson = JSON.stringify({ ...existing, ...config });
    }
    if (minDelayMs !== undefined) updates.minDelayMs = Math.max(250, Number(minDelayMs) || 1500);
    if (maxDelayMs !== undefined) updates.maxDelayMs = Math.max(updates.minDelayMs ?? gateway.minDelayMs, Number(maxDelayMs) || 3000);
    if (dailyLimit !== undefined) updates.dailyLimit = Math.max(0, Number(dailyLimit) || 0);
    if (fallbackGatewayId !== undefined) updates.fallbackGatewayId = fallbackGatewayId ? Number(fallbackGatewayId) : null;
    if (webhookUrl !== undefined) updates.webhookUrl = webhookUrl ? String(webhookUrl).trim() : null;
    if (webhookSecret !== undefined) updates.webhookSecret = webhookSecret ? String(webhookSecret).trim() : null;

    await gateway.update(updates);
    res.json({ success: true, gateway: serializeGateway(gateway) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authJwt, async (req, res, next) => {
  try {
    const gateway = await SmsGateway.findByPk(req.params.id);
    if (!gateway) throw new AppError('Gateway not found', 404, 'GATEWAY_NOT_FOUND');
    await gateway.destroy();
    res.json({ success: true, message: 'Gateway deleted' });
  } catch (err) {
    next(err);
  }
});

// Rotate Android SIM pairing key & return fresh QR code + Termux 1-liner
router.post('/:id/pair', authJwt, async (req, res, next) => {
  try {
    const gateway = await SmsGateway.findByPk(req.params.id);
    if (!gateway) throw new AppError('Gateway not found', 404, 'GATEWAY_NOT_FOUND');
    if (gateway.type !== 'android_sim') {
      throw new AppError('QR pairing is only for Android SIM gateways', 400, 'INVALID_GATEWAY_TYPE');
    }

    const gen = generateAgentKey();
    await gateway.update({ agentKeyPrefix: gen.keyPrefix, agentKeyHash: gen.keyHash });

    const baseUrl = getBaseUrl(req);
    const pairPayload = JSON.stringify({
      serverUrl: baseUrl,
      gatewayId: gateway.id,
      gatewayName: gateway.name,
      agentKey: gen.plainKey,
      simSlot: gateway.simSlot,
    });
    const qrDataUrl = await QRCode.toDataURL(pairPayload, { width: 280, margin: 2 });

    res.json({
      success: true,
      gateway: serializeGateway(gateway),
      pairing: {
        agentKey: gen.plainKey,
        qrDataUrl,
        termuxCommand: `curl -s "${baseUrl}/api/agent/termux.sh?key=${gen.plainKey}" | bash`,
        serverUrl: baseUrl,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Test send from dashboard
router.post('/:id/test-send', authJwt, async (req, res, next) => {
  try {
    const gateway = await SmsGateway.findByPk(req.params.id);
    if (!gateway) throw new AppError('Gateway not found', 404, 'GATEWAY_NOT_FOUND');

    const { phone, message, senderId } = req.body || {};
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) throw new AppError('Valid phone number is required (e.g. +94751631755)', 400, 'INVALID_PHONE');
    if (!message || !String(message).trim()) throw new AppError('Message text is required', 400, 'VALIDATION_ERROR');

    const bodyStr = String(message);
    const record = await SmsMessage.create({
      gatewayId: gateway.id,
      direction: 'outbound',
      recipientPhone: normalized.digits,
      senderId: senderId || gateway.senderId || null,
      body: bodyStr,
      segments: calculateSmsSegments(bodyStr),
      status: 'queued',
      queuedAt: new Date(),
    });

    let jobId = `android-pull-${record.id}`;
    if (gateway.type !== 'android_sim') {
      const enqueued = await enqueueProviderSmsJob({ gatewayId: gateway.id, messageId: record.id });
      jobId = enqueued.jobId;
    }
    await record.update({ jobId });

    res.status(202).json({
      success: true,
      messageId: record.id,
      status: record.status,
      segments: record.segments,
      gatewayType: gateway.type,
      jobId,
    });
  } catch (err) {
    next(err);
  }
});

// Tokens CRUD
router.post('/:id/tokens', authJwt, async (req, res, next) => {
  try {
    const gateway = await SmsGateway.findByPk(req.params.id);
    if (!gateway) throw new AppError('Gateway not found', 404, 'GATEWAY_NOT_FOUND');
    const generated = generateApiToken();
    const record = await ApiToken.create({
      gatewayId: gateway.id,
      name: String(req.body?.name || 'API Token').trim(),
      tokenPrefix: generated.tokenPrefix,
      tokenHash: generated.tokenHash,
      isActive: true,
    });
    res.status(201).json({
      success: true,
      token: generated.plainToken,
      record: {
        id: record.id,
        name: record.name,
        tokenPrefix: record.tokenPrefix,
        isActive: record.isActive,
        createdAt: record.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/tokens/:tokenId', authJwt, async (req, res, next) => {
  try {
    const record = await ApiToken.findByPk(req.params.tokenId);
    if (!record) throw new AppError('Token not found', 404, 'TOKEN_NOT_FOUND');
    await record.update({ isActive: false, revokedAt: new Date() });
    res.json({ success: true, message: 'API token revoked' });
  } catch (err) {
    next(err);
  }
});

export default router;
