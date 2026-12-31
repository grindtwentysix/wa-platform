import { SmsGateway } from '../models/index.js';
import { hashToken } from '../services/tokenService.js';
import { AppError } from './errorHandler.js';

export async function authAgentKey(req, _res, next) {
  try {
    const auth = req.headers.authorization || '';
    const raw =
      (auth.startsWith('Bearer ') ? auth.slice(7).trim() : null) ||
      req.headers['x-agent-key'] ||
      req.query?.key ||
      req.body?.agentKey;

    if (!raw || !String(raw).startsWith('agt_')) {
      throw new AppError('Valid agt_ Android agent key required', 401, 'INVALID_AGENT_KEY');
    }

    const gateway = await SmsGateway.findOne({
      where: { agentKeyHash: hashToken(String(raw).trim()), type: 'android_sim' },
    });

    if (!gateway) {
      throw new AppError('Android agent key is invalid or rotated', 401, 'INVALID_AGENT_KEY');
    }

    req.gateway = gateway;
    next();
  } catch (err) {
    next(err);
  }
}
