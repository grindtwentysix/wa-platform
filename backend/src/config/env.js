import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..', '..');

function parseIntEnv(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  appName: process.env.APP_NAME || 'WA Platform',
  port: parseIntEnv(process.env.PORT, 3001),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:8080,http://localhost:8443')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production-super-secret-jwt-key',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  tempTokenExpiresIn: process.env.TEMP_TOKEN_EXPIRES_IN || '5m',

  db: {
    dialect: process.env.DB_DIALECT || 'mysql',
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseIntEnv(process.env.DB_PORT, 3306),
    name: process.env.DB_NAME || 'wa_platform',
    user: process.env.DB_USER || 'wa_user',
    password: process.env.DB_PASSWORD || 'wa_password',
    storage: process.env.DB_STORAGE || ':memory:',
    logging: process.env.DB_LOGGING === 'true',
  },

  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseIntEnv(process.env.REDIS_PORT, 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseIntEnv(process.env.REDIS_DB, 0),
  },

  sessionsDir: process.env.SESSIONS_DIR
    ? path.resolve(process.env.SESSIONS_DIR)
    : path.join(backendRoot, 'sessions'),

  queue: {
    defaultMinDelayMs: parseIntEnv(process.env.DEFAULT_MIN_DELAY_MS, 1500),
    defaultMaxDelayMs: parseIntEnv(process.env.DEFAULT_MAX_DELAY_MS, 3500),
    maxAttempts: parseIntEnv(process.env.QUEUE_MAX_ATTEMPTS, 3),
    backoffDelayMs: parseIntEnv(process.env.QUEUE_BACKOFF_DELAY_MS, 5000),
  },

  rateLimit: {
    authWindowMs: parseIntEnv(process.env.AUTH_RATE_WINDOW_MS, 15 * 60 * 1000),
    authMax: parseIntEnv(process.env.AUTH_RATE_MAX, 30),
    apiWindowMs: parseIntEnv(process.env.API_RATE_WINDOW_MS, 60 * 1000),
    apiMax: parseIntEnv(process.env.API_RATE_MAX, 120),
  },

  seedAdmin: {
    email: process.env.ADMIN_EMAIL || 'admin@waplatform.local',
    password: process.env.ADMIN_PASSWORD || 'Admin@123456',
    name: process.env.ADMIN_NAME || 'Platform Admin',
  },
};
