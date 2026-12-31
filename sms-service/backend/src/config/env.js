import 'dotenv/config';

function parseIntEnv(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  appName: process.env.APP_NAME || 'SMS Platform',
  port: parseIntEnv(process.env.PORT, 3002),
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5174,http://localhost:3002,http://localhost:8081')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'change-me-sms-platform-jwt-secret-64-chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  tempTokenExpiresIn: process.env.TEMP_TOKEN_EXPIRES_IN || '5m',

  db: {
    dialect: process.env.DB_DIALECT || 'mysql',
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseIntEnv(process.env.DB_PORT, 3306),
    name: process.env.DB_NAME || 'sms_platform',
    user: process.env.DB_USER || 'sms_user',
    password: process.env.DB_PASSWORD || 'sms_password',
    storage: process.env.DB_STORAGE || ':memory:',
    logging: process.env.DB_LOGGING === 'true',
  },

  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseIntEnv(process.env.REDIS_PORT, 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseIntEnv(process.env.REDIS_DB, 1),
  },

  queue: {
    defaultMinDelayMs: parseIntEnv(process.env.DEFAULT_MIN_DELAY_MS, 1500),
    defaultMaxDelayMs: parseIntEnv(process.env.DEFAULT_MAX_DELAY_MS, 3000),
    maxAttempts: parseIntEnv(process.env.QUEUE_MAX_ATTEMPTS, 3),
    backoffDelayMs: parseIntEnv(process.env.QUEUE_BACKOFF_DELAY_MS, 5000),
  },

  agentOfflineTimeoutMs: parseIntEnv(process.env.AGENT_OFFLINE_TIMEOUT_MS, 60000),

  rateLimit: {
    authWindowMs: parseIntEnv(process.env.AUTH_RATE_WINDOW_MS, 15 * 60 * 1000),
    authMax: parseIntEnv(process.env.AUTH_RATE_MAX, 30),
    apiWindowMs: parseIntEnv(process.env.API_RATE_WINDOW_MS, 60 * 1000),
    apiMax: parseIntEnv(process.env.API_RATE_MAX, 180),
  },

  seedAdmin: {
    email: process.env.ADMIN_EMAIL || 'admin@smsplatform.local',
    password: process.env.ADMIN_PASSWORD || 'Admin@123456',
    name: process.env.ADMIN_NAME || 'Platform Admin',
  },
};
