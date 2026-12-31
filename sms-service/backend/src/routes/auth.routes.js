import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { authJwt, signAccessToken, signTemp2faToken } from '../middleware/authJwt.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();
authenticator.options = { window: 1 };

const serializeUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  totpEnabled: Boolean(u.totpEnabled),
  createdAt: u.createdAt,
});

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) throw new AppError('Email and password are required', 400, 'VALIDATION_ERROR');

    const user = await User.findOne({ where: { email: String(email).trim().toLowerCase() } });
    if (!user) throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');

    const valid = await bcrypt.compare(String(password), user.passwordHash);
    if (!valid) throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');

    if (user.totpEnabled && user.totpSecret) {
      return res.json({
        success: true,
        requires2fa: true,
        tempToken: signTemp2faToken(user),
      });
    }

    return res.json({
      success: true,
      requires2fa: false,
      token: signAccessToken(user),
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/2fa/verify', authRateLimiter, async (req, res, next) => {
  try {
    const { tempToken, code } = req.body || {};
    if (!tempToken || !code) throw new AppError('Temporary token and 6-digit code are required', 400, 'VALIDATION_ERROR');

    let payload;
    try {
      payload = jwt.verify(String(tempToken), env.jwtSecret);
    } catch {
      throw new AppError('2FA session expired. Please sign in again.', 401, 'EXPIRED_2FA_TOKEN');
    }
    if (payload.type !== '2fa_pending') throw new AppError('Invalid 2FA token', 401, 'INVALID_2FA_TOKEN');

    const user = await User.findByPk(payload.sub);
    if (!user || !user.totpSecret) throw new AppError('2FA is not configured', 400, 'TOTP_NOT_CONFIGURED');

    const ok = authenticator.verify({ token: String(code).replace(/\s+/g, ''), secret: user.totpSecret });
    if (!ok) throw new AppError('Invalid authenticator code', 401, 'INVALID_OTP');

    res.json({ success: true, token: signAccessToken(user), user: serializeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authJwt, (req, res) => {
  res.json({ success: true, user: serializeUser(req.user) });
});

router.post('/2fa/setup', authJwt, async (req, res, next) => {
  try {
    const secret = authenticator.generateSecret();
    await req.user.update({ totpSecret: secret, totpEnabled: false });
    const otpauthUrl = authenticator.keyuri(req.user.email, env.appName, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 240, margin: 2 });
    res.json({ success: true, secret, otpauthUrl, qrDataUrl });
  } catch (err) {
    next(err);
  }
});

router.post('/2fa/enable', authJwt, async (req, res, next) => {
  try {
    const { code } = req.body || {};
    if (!req.user.totpSecret) throw new AppError('Run 2FA setup first', 400, 'TOTP_NOT_INITIALIZED');
    const ok = authenticator.verify({ token: String(code || '').replace(/\s+/g, ''), secret: req.user.totpSecret });
    if (!ok) throw new AppError('Invalid 6-digit verification code', 400, 'INVALID_OTP');
    await req.user.update({ totpEnabled: true });
    res.json({ success: true, user: serializeUser(req.user) });
  } catch (err) {
    next(err);
  }
});

router.post('/2fa/disable', authJwt, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    const valid = await bcrypt.compare(String(password || ''), req.user.passwordHash);
    if (!valid) throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
    await req.user.update({ totpEnabled: false, totpSecret: null });
    res.json({ success: true, user: serializeUser(req.user) });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authJwt, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      throw new AppError('New password must be at least 8 characters', 400, 'VALIDATION_ERROR');
    }
    const valid = await bcrypt.compare(String(currentPassword), req.user.passwordHash);
    if (!valid) throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
    const passwordHash = await bcrypt.hash(String(newPassword), 12);
    await req.user.update({ passwordHash });
    res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    next(err);
  }
});

export default router;
