import { Router } from 'express';
import { Op } from 'sequelize';
import { Device, Message } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';

const router = Router();

function formatDateKey(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

router.get('/overview', authJwt, async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(1, Number.parseInt(req.query.days, 10) || 7));
    const now = new Date();
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));

    const [devices, recentMessages] = await Promise.all([
      Device.findAll({ attributes: ['id', 'name', 'phoneNumber', 'status'] }),
      Message.findAll({
        where: { createdAt: { [Op.gte]: startDate } },
        attributes: ['deviceId', 'direction', 'status', 'createdAt'],
      }),
    ]);

    const buckets = new Map();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(startDate.getTime() + i * 86400000);
      const key = formatDateKey(d);
      buckets.set(key, { date: key, sent: 0, failed: 0, queued: 0, inbound: 0 });
    }

    const totals = {
      totalDevices: devices.length,
      connectedDevices: devices.filter((d) => d.status === 'connected').length,
      outboundTotal: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      queued: 0,
      inbound: 0,
    };

    const perDeviceMap = new Map(
      devices.map((d) => [
        d.id,
        { id: d.id, name: d.name, phoneNumber: d.phoneNumber, status: d.status, sent: 0, failed: 0, queued: 0 },
      ]),
    );

    for (const msg of recentMessages) {
      const key = formatDateKey(new Date(msg.createdAt));
      const bucket = buckets.get(key);
      const devStats = perDeviceMap.get(msg.deviceId);

      if (msg.direction === 'inbound') {
        totals.inbound += 1;
        if (bucket) bucket.inbound += 1;
        continue;
      }

      totals.outboundTotal += 1;
      if (msg.status === 'sent' || msg.status === 'delivered' || msg.status === 'read') {
        totals.sent += 1;
        if (msg.status === 'delivered') totals.delivered += 1;
        if (msg.status === 'read') totals.read += 1;
        if (bucket) bucket.sent += 1;
        if (devStats) devStats.sent += 1;
      } else if (msg.status === 'failed') {
        totals.failed += 1;
        if (bucket) bucket.failed += 1;
        if (devStats) devStats.failed += 1;
      } else {
        totals.queued += 1;
        if (bucket) bucket.queued += 1;
        if (devStats) devStats.queued += 1;
      }
    }

    const completed = totals.sent + totals.failed;
    const successRate = completed > 0 ? Number(((totals.sent / completed) * 100).toFixed(1)) : 100;

    res.json({
      success: true,
      rangeDays: days,
      totals: {
        ...totals,
        successRate,
      },
      series: Array.from(buckets.values()),
      perDevice: Array.from(perDeviceMap.values()),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
