import { Router } from 'express';
import { Op } from 'sequelize';
import { SmsGateway, SmsMessage } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';
import { AppError } from '../middleware/errorHandler.js';
import { enqueueProviderSmsJob } from '../services/queueService.js';

const router = Router();

router.get('/', authJwt, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const where = {};

    if (req.query.gatewayId) where.gatewayId = Number(req.query.gatewayId);
    if (req.query.status) where.status = req.query.status;
    if (req.query.direction) where.direction = req.query.direction;
    if (req.query.search) {
      const q = String(req.query.search).trim();
      where[Op.or] = [
        { recipientPhone: { [Op.like]: `%${q}%` } },
        { body: { [Op.like]: `%${q}%` } },
      ];
    }

    const { count, rows } = await SmsMessage.findAndCountAll({
      where,
      include: [{ model: SmsGateway, as: 'gateway', attributes: ['id', 'name', 'type', 'phoneNumber'] }],
      order: [['createdAt', 'DESC']],
      limit,
      offset: (page - 1) * limit,
    });

    res.json({
      success: true,
      pagination: { page, limit, total: count, totalPages: Math.max(1, Math.ceil(count / limit)) },
      messages: rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/retry', authJwt, async (req, res, next) => {
  try {
    const msg = await SmsMessage.findByPk(req.params.id, { include: [{ model: SmsGateway, as: 'gateway' }] });
    if (!msg) throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');

    await msg.update({ status: 'queued', errorMessage: null });
    if (msg.gateway && msg.gateway.type !== 'android_sim') {
      const { jobId } = await enqueueProviderSmsJob({ gatewayId: msg.gatewayId, messageId: msg.id });
      await msg.update({ jobId });
    }

    res.json({ success: true, messageId: msg.id, status: 'queued' });
  } catch (err) {
    next(err);
  }
});

export default router;
