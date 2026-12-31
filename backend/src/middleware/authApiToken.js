import { ApiToken, Device } from '../models/index.js';
import { extractBearerOrApiToken, hashApiToken, TOKEN_PREFIX } from '../services/tokenService.js';
import { AppError } from './errorHandler.js';

export async function authApiToken(req, _res, next) {
  try {
    const plainToken = extractBearerOrApiToken(req);
    if (!plainToken || !plainToken.startsWith(TOKEN_PREFIX)) {
      return next(new AppError('Missing or malformed wap_ API token', 401, 'INVALID_API_TOKEN'));
    }

    const tokenHash = hashApiToken(plainToken);
    const apiToken = await ApiToken.findOne({
      where: { tokenHash, isActive: true },
      include: [{ model: Device, as: 'device' }],
    });

    if (!apiToken || !apiToken.device) {
      return next(new AppError('Invalid or revoked API token', 401, 'INVALID_API_TOKEN'));
    }

    req.apiToken = apiToken;
    req.device = apiToken.device;

    // Non-blocking touch of lastUsedAt
    apiToken.update({ lastUsedAt: new Date() }).catch(() => {});

    return next();
  } catch (err) {
    return next(err);
  }
}
