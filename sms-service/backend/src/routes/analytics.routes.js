import { Router } from 'express';
import { Op } from 'sequelize';
import { SmsGateway, SmsMessage } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';
import { computeEffectiveStatus } from './gateway.routes.js';

const router = Router();

function formatDateKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

router.get('/overview', authJwt, async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(1, Number.parseInt(req.query.days, 10) || 7));
    const now = new Date();
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));

    const [gateways, recent] = await Promise.all([
      SmsGateway.findAll(),
      SmsMessage.findAll({
        where: { createdAt: { [Op.gte]: startDate } },
        attributes: ['gatewayId', 'direction', 'status', 'segments', 'createdAt'],
      }),
    ]);

    const buckets = new Map();
    for (let i = 0; i < days; i += 1) {
      const key = formatDateKey(new Date(startDate.getTime() + i * 86400000));
      buckets.set(key, { date: key, sent: 0, failed: 0, queued: 0, inbound: 0 });
    }

    const totals = {
      totalGateways: gateways.length,
      onlineGateways: gateways.filter((g) => ['online', 'ready'].includes(computeEffectiveStatus(g))).length,
      outboundTotal: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
      queued: 0,
      inbound: 0,
      totalSegments: 0,
    };

    const perGateway = new Map(
      gateways.map((g) => [
        g.id,
        { id: g.id, name: g.name, type: g.type, status: computeEffectiveStatus(g), sent: 0, failed: 0, queued: 0 },
      ]),
    );

    for (const msg of recent) {
      const key = formatDateKey(new Date(msg.createdAt));
      const bucket = buckets.get(key);
      const gwStat = perGateway.get(msg.gatewayId);

      if (msg.direction === 'inbound') {
        totals.inbound += 1;
        if (bucket) bucket.inbound += 1;
        continue;
      }

      totals.outboundTotal += 1;
      totals.totalSegments += Number(msg.segments) || 1;
      if (msg.status === 'sent' || msg.status === 'delivered') {
        totals.sent += 1;
        if (msg.status === 'delivered') totals.delivered += 1;
        if (bucket) bucket.sent += 1;
        if (gwStat) gwStat.sent += 1;
      } else if (msg.status === 'failed') {
        totals.failed += 1;
        if (bucket) bucket.failed += 1;
        if (gwStat) gwStat.failed += 1;
      } else {
        totals.queued += 1;
        if (bucket) bucket.queued += 1;
        if (gwStat) gwStat.queued += 1;
      }
    }

    const completed = totals.sent + totals.failed;
    const successRate = completed > 0 ? Number(((totals.sent / completed) * 100).toFixed(1)) : 100;

    res.json({
      success: true,
      rangeDays: days,
      totals: { ...totals, successRate },
      series: Array.from(buckets.values()),
      perGateway: Array.from(perGateway.values()),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
