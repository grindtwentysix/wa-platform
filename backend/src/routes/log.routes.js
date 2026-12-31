import { Router } from 'express';
import { Op } from 'sequelize';
import { Device, Message } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';
import { AppError } from '../middleware/errorHandler.js';
import { enqueueMessageJob } from '../services/queueService.js';

const router = Router();

router.get('/', authJwt, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const offset = (page - 1) * limit;

    const where = {};
    if (req.query.deviceId) where.deviceId = Number(req.query.deviceId);
    if (req.query.status) where.status = String(req.query.status);
    if (req.query.direction) where.direction = String(req.query.direction);
    if (req.query.search) {
      const q = `%${String(req.query.search).trim()}%`;
      where[Op.or] = [
        { recipientPhone: { [Op.like]: q } },
        { body: { [Op.like]: q } },
        { waMessageId: { [Op.like]: q } },
      ];
    }

    const { rows, count } = await Message.findAndCountAll({
      where,
      include: [{ model: Device, as: 'device', attributes: ['id', 'name', 'phoneNumber'] }],
      order: [['createdAt', 'DESC']],
      limit,
      offset,
    });

    res.json({
      success: true,
      messages: rows,
      pagination: {
        page,
        limit,
        total: count,
        totalPages: Math.max(1, Math.ceil(count / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/retry', authJwt, async (req, res, next) => {
  try {
    const message = await Message.findByPk(req.params.id);
    if (!message) {
      throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
    }
    if (message.direction !== 'outbound') {
      throw new AppError('Only outbound messages can be retried', 400, 'INVALID_RETRY');
    }

    await message.update({
      status: 'queued',
      errorMessage: null,
      queuedAt: new Date(),
    });

    const { jobId } = await enqueueMessageJob({
      deviceId: message.deviceId,
      messageId: message.id,
    });

    await message.update({ jobId });

    res.json({
      success: true,
      messageId: message.id,
      status: 'queued',
      jobId,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
