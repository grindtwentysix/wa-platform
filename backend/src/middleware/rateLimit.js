import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const authRateLimiter = rateLimit({
  windowMs: env.rateLimit.authWindowMs,
  max: env.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please wait and try again.',
    },
  },
});

export const sendApiRateLimiter = rateLimit({
  windowMs: env.rateLimit.apiWindowMs,
  max: env.rateLimit.apiMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
  keyGenerator: (req) => req.apiToken?.tokenHash || req.ip,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'API rate limit exceeded. Slow down message requests.',
    },
  },
});
