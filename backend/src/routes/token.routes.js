import { Router } from 'express';
import { ApiToken, Device } from '../models/index.js';
import { authJwt } from '../middleware/authJwt.js';
import { AppError } from '../middleware/errorHandler.js';
import { generateApiToken } from '../services/tokenService.js';

const router = Router();

router.get('/devices/:deviceId/tokens', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.deviceId);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const tokens = await ApiToken.findAll({
      where: { deviceId: device.id },
      attributes: ['id', 'deviceId', 'name', 'tokenPrefix', 'isActive', 'lastUsedAt', 'revokedAt', 'createdAt'],
      order: [['createdAt', 'DESC']],
    });

    res.json({ success: true, tokens });
  } catch (err) {
    next(err);
  }
});

router.post('/devices/:deviceId/tokens', authJwt, async (req, res, next) => {
  try {
    const device = await Device.findByPk(req.params.deviceId);
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const name = req.body?.name ? String(req.body.name).trim() : 'API Token';
    const generated = generateApiToken();

    const record = await ApiToken.create({
      deviceId: device.id,
      name,
      tokenPrefix: generated.tokenPrefix,
      tokenHash: generated.tokenHash,
      isActive: true,
    });

    res.status(201).json({
      success: true,
      token: {
        id: record.id,
        deviceId: record.deviceId,
        name: record.name,
        tokenPrefix: record.tokenPrefix,
        isActive: record.isActive,
        createdAt: record.createdAt,
      },
      plainToken: generated.plainToken,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/tokens/:tokenId', authJwt, async (req, res, next) => {
  try {
    const record = await ApiToken.findByPk(req.params.tokenId);
    if (!record) {
      throw new AppError('API token not found', 404, 'TOKEN_NOT_FOUND');
    }

    await record.update({
      isActive: false,
      revokedAt: new Date(),
    });

    res.json({
      success: true,
      message: 'API token revoked',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
