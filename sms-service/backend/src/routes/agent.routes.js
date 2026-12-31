import { Router } from 'express';
import { Op } from 'sequelize';
import { env } from '../config/env.js';
import { SmsGateway, SmsMessage } from '../models/index.js';
import { authAgentKey } from '../middleware/authAgentKey.js';
import { AppError } from '../middleware/errorHandler.js';
import { normalizePhoneNumber } from '../services/phoneService.js';
import { dispatchWebhook } from '../services/webhookService.js';

const router = Router();

// Android phone heartbeat: reports telemetry & keeps gateway "online"
router.post('/heartbeat', authAgentKey, async (req, res, next) => {
  try {
    const { batteryLevel, carrierName, deviceModel, phoneNumber } = req.body || {};
    const updates = { status: 'online', lastSeenAt: new Date(), lastError: null };
    if (batteryLevel !== undefined && batteryLevel !== null) updates.batteryLevel = Number(batteryLevel);
    if (carrierName) updates.carrierName = String(carrierName).slice(0, 80);
    if (deviceModel) updates.deviceModel = String(deviceModel).slice(0, 120);
    if (phoneNumber) updates.phoneNumber = String(phoneNumber).slice(0, 40);

    await req.gateway.update(updates);
    res.json({
      success: true,
      gatewayId: req.gateway.id,
      minDelayMs: req.gateway.minDelayMs,
      maxDelayMs: req.gateway.maxDelayMs,
      simSlot: req.gateway.simSlot,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// Android phone pulls next queued SMS messages to send via its SIM card
router.get('/pending', authAgentKey, async (req, res, next) => {
  try {
    const limit = Math.min(10, Math.max(1, Number.parseInt(req.query.limit, 10) || 3));
    await req.gateway.update({ status: 'online', lastSeenAt: new Date() });

    // Check daily SIM cap
    if (req.gateway.dailyLimit > 0) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const sentToday = await SmsMessage.count({
        where: {
          gatewayId: req.gateway.id,
          direction: 'outbound',
          status: ['sent', 'delivered'],
          sentAt: { [Op.gte]: startOfDay },
        },
      });
      if (sentToday >= req.gateway.dailyLimit) {
        return res.json({ success: true, messages: [], dailyLimitReached: true });
      }
    }

    const queued = await SmsMessage.findAll({
      where: { gatewayId: req.gateway.id, direction: 'outbound', status: 'queued' },
      order: [['queuedAt', 'ASC']],
      limit,
    });

    const dispatched = [];
    for (const msg of queued) {
      await msg.update({ status: 'dispatched', attempts: (msg.attempts || 0) + 1 });
      dispatched.push({
        id: msg.id,
        to: `+${msg.recipientPhone}`,
        phone: msg.recipientPhone,
        body: msg.body,
        simSlot: req.gateway.simSlot,
      });
    }

    res.json({
      success: true,
      minDelayMs: req.gateway.minDelayMs,
      maxDelayMs: req.gateway.maxDelayMs,
      messages: dispatched,
    });
  } catch (err) {
    next(err);
  }
});

// Android phone reports send result (sent / delivered / failed)
router.post('/report', authAgentKey, async (req, res, next) => {
  try {
    const { messageId, status, errorMessage, providerMessageId } = req.body || {};
    if (!messageId || !['sent', 'delivered', 'failed'].includes(status)) {
      throw new AppError('messageId and valid status (sent|delivered|failed) are required', 400, 'VALIDATION_ERROR');
    }

    const msg = await SmsMessage.findOne({ where: { id: messageId, gatewayId: req.gateway.id } });
    if (!msg) throw new AppError('Message not found for this gateway', 404, 'MESSAGE_NOT_FOUND');

    const updates = {
      status,
      errorMessage: errorMessage ? String(errorMessage).slice(0, 500) : null,
      ...(providerMessageId ? { providerMessageId: String(providerMessageId) } : {}),
    };
    if (status === 'sent' && !msg.sentAt) updates.sentAt = new Date();
    if (status === 'delivered') {
      if (!msg.sentAt) updates.sentAt = new Date();
      updates.deliveredAt = new Date();
    }

    await msg.update(updates);
    await req.gateway.update({
      status: 'online',
      lastSeenAt: new Date(),
      ...(status === 'failed' ? { lastError: updates.errorMessage } : { lastError: null }),
    });

    if (req.gateway.webhookUrl) {
      await dispatchWebhook(req.gateway, `sms.${status}`, {
        messageId: msg.id,
        recipientPhone: msg.recipientPhone,
        status,
        errorMessage: updates.errorMessage,
      });
    }

    res.json({ success: true, messageId: msg.id, status });
  } catch (err) {
    next(err);
  }
});

// Android phone forwards incoming SMS received by the SIM card
router.post('/inbound', authAgentKey, async (req, res, next) => {
  try {
    const { from, body } = req.body || {};
    if (!from || !body) throw new AppError('from and body are required', 400, 'VALIDATION_ERROR');
    const normalized = normalizePhoneNumber(from);
    const phoneDigits = normalized ? normalized.digits : String(from).replace(/\s+/g, '');

    const saved = await SmsMessage.create({
      gatewayId: req.gateway.id,
      direction: 'inbound',
      recipientPhone: phoneDigits,
      body: String(body),
      segments: 1,
      status: 'delivered',
      queuedAt: new Date(),
      sentAt: new Date(),
      deliveredAt: new Date(),
    });

    if (req.gateway.webhookUrl) {
      await dispatchWebhook(req.gateway, 'sms.received', {
        messageId: saved.id,
        from: phoneDigits,
        body: saved.body,
      });
    }

    res.status(201).json({ success: true, messageId: saved.id });
  } catch (err) {
    next(err);
  }
});

// Zero-compile Termux Android SIM Gateway agent script!
router.get('/termux.sh', authAgentKey, (req, res) => {
  const baseUrl = env.publicUrl || `${req.protocol}://${req.get('host')}`;
  const rawKey = String(req.query.key || req.headers['x-agent-key'] || '');
  const simSlot = req.gateway.simSlot || 0;

  const script = `#!/data/data/com.termux/files/usr/bin/bash
# SMS Platform — Android SIM Gateway Agent (Termux + Termux:API)
# Gateway: ${req.gateway.name} (ID ${req.gateway.id})
# Requires: pkg install curl jq termux-api  +  Termux:API app installed with SMS permission

SERVER_URL="${baseUrl}"
AGENT_KEY="${rawKey}"
SIM_SLOT="${simSlot}"

echo "=========================================="
echo " SMS Platform Android SIM Agent Starting"
echo " Server : $SERVER_URL"
echo " Gateway: ${req.gateway.name}"
echo "=========================================="

if ! command -v termux-sms-send >/dev/null 2>&1; then
  echo "Installing dependencies (curl, jq, termux-api)..."
  pkg update -y && pkg install -y curl jq termux-api
fi

while true; do
  BAT=$(termux-battery-status 2>/dev/null | jq -r '.percentage // empty')
  MODEL=$(getprop ro.product.model 2>/dev/null || echo "Android")
  CARRIER=$(getprop gsm.operator.alpha 2>/dev/null || echo "SIM")

  curl -s -X POST "$SERVER_URL/api/agent/heartbeat" \\
    -H "Authorization: Bearer $AGENT_KEY" \\
    -H "Content-Type: application/json" \\
    -d "{\\"batteryLevel\\":\${BAT:-null},\\"deviceModel\\":\\"$MODEL\\",\\"carrierName\\":\\"$CARRIER\\"}" >/dev/null

  RESP=$(curl -s "$SERVER_URL/api/agent/pending?limit=3" -H "Authorization: Bearer $AGENT_KEY")
  COUNT=$(echo "$RESP" | jq -r '.messages | length // 0' 2>/dev/null || echo 0)

  if [ "$COUNT" -gt 0 ]; then
    echo "$RESP" | jq -c '.messages[]' | while read -r row; do
      ID=$(echo "$row" | jq -r '.id')
      TO=$(echo "$row" | jq -r '.to')
      BODY=$(echo "$row" | jq -r '.body')
      echo "[$(date +%H:%M:%S)] Sending SMS $ID -> $TO"
      if termux-sms-send -n "$TO" -s "$SIM_SLOT" "$BODY" 2>/tmp/sms_err.txt; then
        curl -s -X POST "$SERVER_URL/api/agent/report" \\
          -H "Authorization: Bearer $AGENT_KEY" \\
          -H "Content-Type: application/json" \\
          -d "{\\"messageId\\":\\"$ID\\",\\"status\\":\\"sent\\"}" >/dev/null
        echo "  -> SENT OK"
      else
        ERR=$(cat /tmp/sms_err.txt | tr '\\n' ' ' | sed 's/"/\\\\"/g')
        curl -s -X POST "$SERVER_URL/api/agent/report" \\
          -H "Authorization: Bearer $AGENT_KEY" \\
          -H "Content-Type: application/json" \\
          -d "{\\"messageId\\":\\"$ID\\",\\"status\\":\\"failed\\",\\"errorMessage\\":\\"$ERR\\"}" >/dev/null
        echo "  -> FAILED: $ERR"
      fi
      sleep 2
    done
  fi
  sleep 3
done
`;

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(script);
});

export default router;
