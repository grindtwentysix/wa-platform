import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { authJwt, signSessionToken, signTwoFactorToken } from '../middleware/authJwt.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    totpEnabled: Boolean(user.totpEnabled),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new AppError('Email and password are required', 400, 'VALIDATION_ERROR');
    }

    const user = await User.findOne({ where: { email: String(email).toLowerCase().trim() } });
    if (!user) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const validPassword = await bcrypt.compare(String(password), user.passwordHash);
    if (!validPassword) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (user.totpEnabled && user.totpSecret) {
      const tempToken = signTwoFactorToken(user);
      return res.json({
        success: true,
        requiresTwoFactor: true,
        tempToken,
      });
    }

    await user.update({ lastLoginAt: new Date() });
    const token = signSessionToken(user);

    return res.json({
      success: true,
      requiresTwoFactor: false,
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/2fa/verify', authRateLimiter, async (req, res, next) => {
  try {
    const { tempToken, code } = req.body || {};
    if (!tempToken || !code) {
      throw new AppError('Temporary token and 6-digit code are required', 400, 'VALIDATION_ERROR');
    }

    let payload;
    try {
      payload = jwt.verify(tempToken, env.jwtSecret);
    } catch {
      throw new AppError('2FA session expired. Please log in again.', 401, 'INVALID_TEMP_TOKEN');
    }

    if (payload.purpose !== '2fa_challenge') {
      throw new AppError('Invalid token purpose', 401, 'INVALID_TEMP_TOKEN');
    }

    const user = await User.findByPk(payload.sub);
    if (!user || !user.totpEnabled || !user.totpSecret) {
      throw new AppError('2FA is not enabled on this account', 400, 'TOTP_NOT_ENABLED');
    }

    const isValid = authenticator.check(String(code).replace(/\s+/g, ''), user.totpSecret);
    if (!isValid) {
      throw new AppError('Invalid authenticator code', 401, 'INVALID_OTP');
    }

    await user.update({ lastLoginAt: new Date() });
    const token = signSessionToken(user);

    return res.json({
      success: true,
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', authJwt, (req, res) => {
  res.json({
    success: true,
    user: serializeUser(req.user),
  });
});

router.post('/2fa/setup', authJwt, async (req, res, next) => {
  try {
    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(req.user.email, env.appName, secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

    await req.user.update({ totpSecret: secret, totpEnabled: false });

    res.json({
      success: true,
      secret,
      otpauthUrl,
      qrCodeDataUrl,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/2fa/enable', authJwt, async (req, res, next) => {
  try {
    const { code } = req.body || {};
    if (!code) {
      throw new AppError('Verification code is required', 400, 'VALIDATION_ERROR');
    }
    if (!req.user.totpSecret) {
      throw new AppError('Run 2FA setup first before enabling', 400, 'TOTP_NOT_INITIALIZED');
    }

    const valid = authenticator.check(String(code).replace(/\s+/g, ''), req.user.totpSecret);
    if (!valid) {
      throw new AppError('Invalid authenticator code', 400, 'INVALID_OTP');
    }

    await req.user.update({ totpEnabled: true });
    res.json({
      success: true,
      user: serializeUser(req.user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/2fa/disable', authJwt, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (!password) {
      throw new AppError('Current password is required to disable 2FA', 400, 'VALIDATION_ERROR');
    }

    const validPassword = await bcrypt.compare(String(password), req.user.passwordHash);
    if (!validPassword) {
      throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
    }

    await req.user.update({ totpEnabled: false, totpSecret: null });
    res.json({
      success: true,
      user: serializeUser(req.user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authJwt, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      throw new AppError('Current password and a new password (min 8 characters) are required', 400, 'VALIDATION_ERROR');
    }

    const valid = await bcrypt.compare(String(currentPassword), req.user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
    }

    const passwordHash = await bcrypt.hash(String(newPassword), 12);
    await req.user.update({ passwordHash });

    res.json({
      success: true,
      message: 'Password updated successfully',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
