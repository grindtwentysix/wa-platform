import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { AppError } from './errorHandler.js';

export function signSessionToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      purpose: 'session',
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn },
  );
}

export function signTwoFactorToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      purpose: '2fa_challenge',
    },
    env.jwtSecret,
    { expiresIn: env.tempTokenExpiresIn },
  );
}

export function createJwtAuthMiddleware({ allowQueryToken = false } = {}) {
  return async function authJwt(req, _res, next) {
    try {
      let token = null;
      const header = req.headers.authorization;
      if (header && header.toLowerCase().startsWith('bearer ')) {
        token = header.slice(7).trim();
      } else if (allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
        token = req.query.token.trim();
      }

      if (!token) {
        return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      }

      let payload;
      try {
        payload = jwt.verify(token, env.jwtSecret);
      } catch {
        return next(new AppError('Invalid or expired session token', 401, 'INVALID_TOKEN'));
      }

      if (payload.purpose !== 'session') {
        return next(new AppError('Invalid token scope', 401, 'INVALID_TOKEN_SCOPE'));
      }

      const user = await User.findByPk(payload.sub);
      if (!user) {
        return next(new AppError('User account not found', 401, 'USER_NOT_FOUND'));
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export const authJwt = createJwtAuthMiddleware();
export const authJwtSse = createJwtAuthMiddleware({ allowQueryToken: true });
