import fs from 'node:fs/promises';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { env } from '../config/env.js';
import { getPubClient, getRedisClient, REDIS_CHANNELS, REDIS_KEYS } from '../config/redis.js';
import { Device, Message } from '../models/index.js';
import { extractPhoneFromJid } from './phoneService.js';
import { dispatchWebhook } from './webhookService.js';
import { clearDatabaseAuthState, useDatabaseAuthState } from './dbAuthState.js';

const baileysLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL || 'warn' });

export class PermanentSendError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PermanentSendError';
    this.permanent = true;
  }
}

export class BaileysManager {
  constructor({ onDeviceConnected, publishEvent, setCachedQr, useDbAuth } = {}) {
    this.sessions = new Map();
    this.onDeviceConnected = onDeviceConnected || null;
    this._customPublishEvent = publishEvent || null;
    this._customSetCachedQr = setCachedQr || null;
    this.useDbAuth = useDbAuth ?? process.env.AUTH_STORE === 'db';
  }

  getSessionDir(deviceId) {
    return path.join(env.sessionsDir, `device-${deviceId}`);
  }

  async publishEvent(deviceId, payload) {
    const event = {
      deviceId: Number(deviceId),
      timestamp: new Date().toISOString(),
      ...payload,
    };
    if (this._customPublishEvent) {
      this._customPublishEvent(Number(deviceId), event);
      return;
    }
    try {
      const pub = getPubClient();
      await pub.publish(
        REDIS_CHANNELS.deviceEvents(deviceId),
        JSON.stringify(event),
      );
    } catch (err) {
      console.error(`[Baileys] Failed publishing event for device ${deviceId}:`, err.message);
    }
  }

  async setCachedQr(deviceId, qrDataUrl) {
    if (this._customSetCachedQr) {
      this._customSetCachedQr(Number(deviceId), qrDataUrl);
      return;
    }
    const redis = getRedisClient();
    const key = REDIS_KEYS.deviceQr(deviceId);
    if (qrDataUrl) {
      await redis.set(key, qrDataUrl, 'EX', 90);
    } else {
      await redis.del(key);
    }
  }

  isConnected(deviceId) {
    const entry = this.sessions.get(Number(deviceId));
    return Boolean(entry && entry.status === 'connected' && entry.sock);
  }

  async connectDevice(deviceId) {
    const id = Number(deviceId);
    const device = await Device.findByPk(id);
    if (!device) {
      console.warn(`[Baileys] Device ${id} not found in DB, skipping connect`);
      return;
    }

    const existing = this.sessions.get(id);
    if (existing?.reconnectTimer) {
      clearTimeout(existing.reconnectTimer);
      existing.reconnectTimer = null;
    }
    if (existing?.sock && (existing.status === 'connected' || existing.status === 'connecting' || existing.status === 'qr')) {
      if (existing.qrDataUrl) {
        await this.publishEvent(id, { type: 'qr', status: 'qr', qrDataUrl: existing.qrDataUrl });
      } else {
        await this.publishEvent(id, {
          type: 'status',
          status: existing.status,
          phoneNumber: device.phoneNumber,
          jid: device.jid,
        });
      }
      return;
    }

    let state;
    let saveCreds;
    if (this.useDbAuth) {
      ({ state, saveCreds } = await useDatabaseAuthState(id));
    } else {
      const sessionDir = this.getSessionDir(id);
      await fs.mkdir(sessionDir, { recursive: true });
      ({ state, saveCreds } = await useMultiFileAuthState(sessionDir));
    }

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch (err) {
      console.warn(`[Baileys] Could not fetch latest WA version, using bundled default:`, err.message);
    }

    const entry = {
      sock: null,
      status: 'connecting',
      qrDataUrl: null,
      retryCount: existing?.retryCount || 0,
      reconnectTimer: null,
      manualStop: false,
    };
    this.sessions.set(id, entry);

    await device.update({ status: 'connecting', lastError: null });
    await this.publishEvent(id, { type: 'status', status: 'connecting' });

    const sock = makeWASocket({
      ...(version ? { version } : {}),
      logger: baileysLogger,
      printQRInTerminal: false,
      browser: Browsers.ubuntu('WA Platform'),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
      },
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
    });

    entry.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      try {
        if (qr) {
          const qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          entry.status = 'qr';
          entry.qrDataUrl = qrDataUrl;
          await this.setCachedQr(id, qrDataUrl);
          await Device.update({ status: 'qr', lastError: null }, { where: { id } });
          await this.publishEvent(id, { type: 'qr', status: 'qr', qrDataUrl });
        }

        if (connection === 'open') {
          const jid = sock.user?.id || null;
          const phoneNumber = extractPhoneFromJid(jid);
          entry.status = 'connected';
          entry.qrDataUrl = null;
          entry.retryCount = 0;

          await this.setCachedQr(id, null);
          await Device.update(
            {
              status: 'connected',
              jid,
              phoneNumber,
              lastError: null,
              lastConnectedAt: new Date(),
            },
            { where: { id } },
          );

          await this.publishEvent(id, {
            type: 'status',
            status: 'connected',
            phoneNumber,
            jid,
          });

          console.log(`[Baileys] Device ${id} connected as ${phoneNumber || jid}`);
          if (this.onDeviceConnected) {
            this.onDeviceConnected(id);
          }
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const reasonMessage = lastDisconnect?.error?.message || `Disconnected (code ${statusCode || 'unknown'})`;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut;

          entry.qrDataUrl = null;
          await this.setCachedQr(id, null);

          if (entry.manualStop) {
            entry.status = 'disconnected';
            entry.sock = null;
            return;
          }

          if (isLoggedOut) {
            console.warn(`[Baileys] Device ${id} logged out from WhatsApp. Clearing session.`);
            entry.status = 'logged_out';
            entry.sock = null;
            await this.clearSessionFiles(id);
            await Device.update(
              { status: 'logged_out', lastError: 'Device logged out from WhatsApp. Scan QR again.' },
              { where: { id } },
            );
            await this.publishEvent(id, {
              type: 'status',
              status: 'logged_out',
              error: 'Device logged out from WhatsApp. Scan QR again.',
            });
            return;
          }

          entry.status = 'disconnected';
          entry.sock = null;
          entry.retryCount += 1;
          const backoffMs = Math.min(60000, 2000 * 2 ** Math.min(entry.retryCount - 1, 5));

          console.warn(
            `[Baileys] Device ${id} closed (${reasonMessage}). Reconnecting in ${backoffMs}ms (attempt ${entry.retryCount})`,
          );

          await Device.update(
            { status: 'connecting', lastError: reasonMessage },
            { where: { id } },
          );
          await this.publishEvent(id, {
            type: 'status',
            status: 'connecting',
            error: reasonMessage,
          });

          entry.reconnectTimer = setTimeout(() => {
            entry.reconnectTimer = null;
            this.connectDevice(id).catch((err) => {
              console.error(`[Baileys] Reconnect error for device ${id}:`, err.message);
            });
          }, backoffMs);
        }
      } catch (err) {
        console.error(`[Baileys] connection.update handler error for device ${id}:`, err);
      }
    });

    sock.ev.on('messages.update', async (updates) => {
      for (const item of updates) {
        const waMessageId = item.key?.id;
        const statusCode = item.update?.status;
        if (!waMessageId || statusCode == null) continue;

        let mappedStatus = null;
        if (statusCode === 3) mappedStatus = 'delivered';
        if (statusCode === 4 || statusCode === 5) mappedStatus = 'read';
        if (!mappedStatus) continue;

        try {
          const msg = await Message.findOne({ where: { waMessageId, deviceId: id } });
          if (msg && msg.status !== 'read') {
            await msg.update({ status: mappedStatus });
            const dev = await Device.findByPk(id);
            if (dev?.webhookUrl) {
              await dispatchWebhook(dev, 'message.status', {
                messageId: msg.id,
                waMessageId,
                status: mappedStatus,
              });
            }
          }
        } catch (err) {
          console.error(`[Baileys] Failed updating receipt for ${waMessageId}:`, err.message);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages: incoming, type }) => {
      if (type !== 'notify' || !Array.isArray(incoming)) return;

      for (const msg of incoming) {
        if (!msg.message || msg.key?.fromMe) continue;
        const remoteJid = msg.key?.remoteJid;
        if (!remoteJid || remoteJid === 'status@broadcast') continue;

        const textBody =
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          msg.message.imageMessage?.caption ||
          msg.message.documentMessage?.caption ||
          msg.message.videoMessage?.caption ||
          '[Media Message]';

        const senderPhone = extractPhoneFromJid(remoteJid) || remoteJid;

        try {
          const saved = await Message.create({
            deviceId: id,
            direction: 'inbound',
            recipientPhone: senderPhone,
            recipientJid: remoteJid,
            messageType: 'text',
            body: textBody,
            status: 'delivered',
            waMessageId: msg.key?.id || null,
            queuedAt: new Date(),
            sentAt: new Date(),
          });

          const dev = await Device.findByPk(id);
          if (dev?.webhookUrl) {
            await dispatchWebhook(dev, 'message.received', {
              messageId: saved.id,
              waMessageId: msg.key?.id,
              from: senderPhone,
              jid: remoteJid,
              pushName: msg.pushName || null,
              body: textBody,
            });
          }
        } catch (err) {
          console.error(`[Baileys] Failed storing inbound message for device ${id}:`, err.message);
        }
      }
    });
  }

  async disconnectDevice(deviceId, { clearSession = false, status = 'disconnected' } = {}) {
    const id = Number(deviceId);
    const entry = this.sessions.get(id);

    if (entry) {
      entry.manualStop = true;
      if (entry.reconnectTimer) {
        clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      if (entry.sock) {
        try {
          if (clearSession) {
            await entry.sock.logout().catch(() => {});
          }
          entry.sock.end(undefined);
        } catch {
          // ignore close errors
        }
      }
      this.sessions.delete(id);
    }

    await this.setCachedQr(id, null);
    if (clearSession) {
      await this.clearSessionFiles(id);
    }

    const exists = await Device.findByPk(id);
    if (exists) {
      await exists.update({ status, lastError: null });
      await this.publishEvent(id, { type: 'status', status });
    }
  }

  async clearSessionFiles(deviceId) {
    if (this.useDbAuth) {
      await clearDatabaseAuthState(deviceId).catch(() => {});
    }
    const dir = this.getSessionDir(deviceId);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }

  async sendMessage(deviceId, messageRecord) {
    const id = Number(deviceId);
    const entry = this.sessions.get(id);
    if (!entry || entry.status !== 'connected' || !entry.sock) {
      throw new Error(`Device ${id} is not connected to WhatsApp`);
    }

    const sock = entry.sock;
    let targetJid = messageRecord.recipientJid;

    if (!targetJid.endsWith('@g.us')) {
      const check = await sock.onWhatsApp(targetJid);
      const match = Array.isArray(check) ? check[0] : null;
      if (!match || !match.exists) {
        throw new PermanentSendError(`Phone number ${messageRecord.recipientPhone} is not registered on WhatsApp`);
      }
      targetJid = match.jid || targetJid;
    }

    let content;
    const type = messageRecord.messageType || 'text';

    if (type === 'text' || !messageRecord.mediaUrl) {
      content = { text: messageRecord.body || '' };
    } else if (type === 'image') {
      content = {
        image: { url: messageRecord.mediaUrl },
        caption: messageRecord.body || undefined,
      };
    } else if (type === 'video') {
      content = {
        video: { url: messageRecord.mediaUrl },
        caption: messageRecord.body || undefined,
      };
    } else if (type === 'audio') {
      content = {
        audio: { url: messageRecord.mediaUrl },
        mimetype: 'audio/mpeg',
      };
    } else {
      content = {
        document: { url: messageRecord.mediaUrl },
        fileName: messageRecord.filename || 'attachment',
        caption: messageRecord.body || undefined,
        mimetype: 'application/octet-stream',
      };
    }

    const sent = await sock.sendMessage(targetJid, content);
    return {
      waMessageId: sent?.key?.id || null,
      recipientJid: targetJid,
    };
  }

  async restoreConnectedDevices() {
    const devices = await Device.findAll({
      where: { status: ['connected', 'connecting'] },
    });

    for (const device of devices) {
      console.log(`[Baileys] Restoring device ${device.id} (${device.name})`);
      this.connectDevice(device.id).catch((err) => {
        console.error(`[Baileys] Restore failed for device ${device.id}:`, err.message);
      });
    }
  }

  async shutdown() {
    const ids = Array.from(this.sessions.keys());
    for (const id of ids) {
      const entry = this.sessions.get(id);
      if (!entry) continue;
      entry.manualStop = true;
      if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
      try {
        entry.sock?.end(undefined);
      } catch {
        // ignore
      }
    }
    this.sessions.clear();
  }
}
