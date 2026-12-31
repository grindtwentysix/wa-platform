import { ApiToken, SmsGateway } from '../models/index.js';
import { hashToken } from '../services/tokenService.js';
import { AppError } from './errorHandler.js';

export function extractApiToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const val = auth.slice(7).trim();
    if (val.startsWith('sms_')) return val;
  }
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) return headerKey.trim();
  if (req.body && typeof req.body.token === 'string' && req.body.token.trim()) return req.body.token.trim();
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return null;
}

export async function authApiToken(req, _res, next) {
  try {
    const raw = extractApiToken(req);
    if (!raw || !raw.startsWith('sms_')) {
      throw new AppError('Valid sms_ API token required (Authorization: Bearer sms_...)', 401, 'INVALID_API_TOKEN');
    }

    const tokenHash = hashToken(raw);
    const tokenRecord = await ApiToken.findOne({
      where: { tokenHash, isActive: true },
      include: [{ model: SmsGateway, as: 'gateway' }],
    });

    if (!tokenRecord || !tokenRecord.gateway) {
      throw new AppError('API token is invalid or revoked', 401, 'INVALID_API_TOKEN');
    }

    tokenRecord.update({ lastUsedAt: new Date() }).catch(() => {});
    req.apiToken = tokenRecord;
    req.gateway = tokenRecord.gateway;
    next();
  } catch (err) {
    next(err);
  }
}
