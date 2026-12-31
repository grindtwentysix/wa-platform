import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { AppError } from './errorHandler.js';

export function signAccessToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role, type: 'access' }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function signTemp2faToken(user) {
  return jwt.sign({ sub: user.id, type: '2fa_pending' }, env.jwtSecret, { expiresIn: env.tempTokenExpiresIn });
}

export async function authJwt(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) throw new AppError('Authentication token required', 401, 'UNAUTHORIZED');

    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.type !== 'access') throw new AppError('Invalid token type', 401, 'UNAUTHORIZED');

    const user = await User.findByPk(payload.sub);
    if (!user) throw new AppError('User account not found', 401, 'UNAUTHORIZED');

    req.user = user;
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    next(new AppError('Invalid or expired session token', 401, 'UNAUTHORIZED'));
  }
}
