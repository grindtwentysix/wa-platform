import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import deviceRoutes from './routes/device.routes.js';
import tokenRoutes from './routes/token.routes.js';
import sendRoutes from './routes/send.routes.js';
import logRoutes from './routes/log.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, true);
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'wa-platform-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/devices', deviceRoutes);
  app.use('/api', tokenRoutes);
  app.use('/api/v1', sendRoutes);
  app.use('/api/messages', logRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // Embedded SMS Gateway (/sms/api/* -> internal SMS process, /sms/* -> SMS React SPA)
  if (process.env.ENABLE_SMS_GATEWAY === 'true') {
    const smsPort = Number(process.env.SMS_INTERNAL_PORT) || 3002;
    app.use('/sms/api', (req, res) => {
      const targetPath = `/api${req.url}`;
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const payload = hasBody && req.body !== undefined ? JSON.stringify(req.body) : null;
      const headers = { ...req.headers, host: `127.0.0.1:${smsPort}` };
      if (payload !== null) {
        headers['content-type'] = 'application/json';
        headers['content-length'] = Buffer.byteLength(payload);
      } else {
        delete headers['content-length'];
      }
      const proxyReq = http.request(
        { hostname: '127.0.0.1', port: smsPort, path: targetPath, method: req.method, headers },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        },
      );
      proxyReq.on('error', (err) => {
        if (!res.headersSent) {
          res.status(503).json({
            success: false,
            error: { code: 'SMS_SERVICE_STARTING', message: `SMS Gateway starting up: ${err.message}` },
          });
        }
      });
      if (payload !== null) proxyReq.write(payload);
      proxyReq.end();
    });

    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const smsDist = path.resolve(__dirname, '..', '..', 'sms-service', 'frontend', 'dist');
    if (fs.existsSync(smsDist)) {
      app.use('/sms', (req, res, next) => {
        if (req.originalUrl === '/sms') return res.redirect(302, '/sms/');
        return next();
      });
      app.use('/sms', express.static(smsDist));
      app.get(/^\/sms\/(?!api(\/|$)).*/, (_req, res) => {
        res.sendFile(path.join(smsDist, 'index.html'));
      });
    }
  }

  if (process.env.SERVE_STATIC_FRONTEND === 'true') {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const distDir = path.resolve(__dirname, '..', '..', 'frontend', 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^\/(?!api(\/|$)|sms(\/|$)).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
