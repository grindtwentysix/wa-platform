import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { authenticator } from 'otplib';

process.env.NODE_ENV = 'test';
process.env.DB_DIALECT = 'sqlite';
process.env.DB_STORAGE = ':memory:';
process.env.JWT_SECRET = 'test-jwt-secret-key';

const enqueuedJobs = [];
const publishedCommands = [];

let app;
let sequelizeRef;
let authToken;
let deviceId;
let wapToken;
let secondTokenId;

before(async () => {
  const { initDatabase, sequelize } = await import('../src/models/index.js');
  const { setQueueAdapter } = await import('../src/services/queueService.js');
  const { createApp } = await import('../src/app.js');
  sequelizeRef = sequelize;

  setQueueAdapter({
    async enqueueMessageJob(payload) {
      const jobId = `mock-job-${enqueuedJobs.length + 1}`;
      enqueuedJobs.push({ ...payload, jobId });
      return { jobId };
    },
    async publishDeviceCommand(action, id) {
      publishedCommands.push({ action, deviceId: Number(id) });
    },
    async getCachedDeviceQr() {
      return null;
    },
    async getDeviceQueueCounts() {
      return { waiting: enqueuedJobs.length, active: 0, delayed: 0, completed: 0, failed: 0 };
    },
  });

  await initDatabase({ force: true, seed: true });
  app = createApp();
});

after(async () => {
  await sequelizeRef?.close();
});

test('GET /api/health returns service ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
});

test('POST /api/auth/login authenticates seeded admin and returns JWT', async () => {
  const bad = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@waplatform.local', password: 'wrong' });
  assert.equal(bad.status, 401);

  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@waplatform.local', password: 'Admin@123456' });
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.requiresTwoFactor, false);
  assert.ok(res.body.token);
  authToken = res.body.token;
});

test('2FA TOTP setup, enable, login challenge, and disable work end-to-end', async () => {
  const setup = await request(app)
    .post('/api/auth/2fa/setup')
    .set('Authorization', `Bearer ${authToken}`);
  assert.equal(setup.status, 200);
  assert.ok(setup.body.secret);
  assert.ok(setup.body.qrCodeDataUrl.startsWith('data:image/png;base64,'));

  const otp = authenticator.generate(setup.body.secret);
  const enable = await request(app)
    .post('/api/auth/2fa/enable')
    .set('Authorization', `Bearer ${authToken}`)
    .send({ code: otp });
  assert.equal(enable.status, 200);
  assert.equal(enable.body.user.totpEnabled, true);

  const loginStep1 = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@waplatform.local', password: 'Admin@123456' });
  assert.equal(loginStep1.status, 200);
  assert.equal(loginStep1.body.requiresTwoFactor, true);
  assert.ok(loginStep1.body.tempToken);

  const otp2 = authenticator.generate(setup.body.secret);
  const loginStep2 = await request(app)
    .post('/api/auth/2fa/verify')
    .send({ tempToken: loginStep1.body.tempToken, code: otp2 });
  assert.equal(loginStep2.status, 200);
  assert.ok(loginStep2.body.token);
  authToken = loginStep2.body.token;

  const disable = await request(app)
    .post('/api/auth/2fa/disable')
    .set('Authorization', `Bearer ${authToken}`)
    .send({ password: 'Admin@123456' });
  assert.equal(disable.status, 200);
  assert.equal(disable.body.user.totpEnabled, false);
});

test('Device CRUD, connect command, and wap_ token lifecycle', async () => {
  const createRes = await request(app)
    .post('/api/devices')
    .set('Authorization', `Bearer ${authToken}`)
    .send({ name: 'Store POS Line', minDelayMs: 1200, maxDelayMs: 2500 });

  assert.equal(createRes.status, 201);
  assert.ok(createRes.body.device.id);
  assert.ok(createRes.body.initialToken.startsWith('wap_'));
  deviceId = createRes.body.device.id;
  wapToken = createRes.body.initialToken;

  const connectRes = await request(app)
    .post(`/api/devices/${deviceId}/connect`)
    .set('Authorization', `Bearer ${authToken}`);
  assert.equal(connectRes.status, 200);
  assert.ok(publishedCommands.some((c) => c.action === 'connect' && c.deviceId === deviceId));

  const extraTok = await request(app)
    .post(`/api/devices/${deviceId}/tokens`)
    .set('Authorization', `Bearer ${authToken}`)
    .send({ name: 'Website Token' });
  assert.equal(extraTok.status, 201);
  assert.ok(extraTok.body.plainToken.startsWith('wap_'));
  secondTokenId = extraTok.body.token.id;

  const revoke = await request(app)
    .delete(`/api/tokens/${secondTokenId}`)
    .set('Authorization', `Bearer ${authToken}`);
  assert.equal(revoke.status, 200);

  const rejectedWithRevoked = await request(app)
    .post('/api/v1/send')
    .set('Authorization', `Bearer ${extraTok.body.plainToken}`)
    .send({ phone: '+94771234567', message: 'Should fail' });
  assert.equal(rejectedWithRevoked.status, 401);
});

test('POST /api/v1/send queues messages, enforces validation & idempotency, and updates logs/analytics', async () => {
  const invalidPhone = await request(app)
    .post('/api/v1/send')
    .set('Authorization', `Bearer ${wapToken}`)
    .send({ phone: 'abc', message: 'Hello' });
  assert.equal(invalidPhone.status, 400);

  const sendRes = await request(app)
    .post('/api/v1/send')
    .set('Authorization', `Bearer ${wapToken}`)
    .send({
      phone: '+94 77 123 4567',
      message: 'Order #551 confirmed!',
      idempotencyKey: 'order-551',
    });
  assert.equal(sendRes.status, 202);
  assert.equal(sendRes.body.status, 'queued');
  assert.ok(sendRes.body.messageId);
  assert.equal(enqueuedJobs.length, 1);

  const dedupRes = await request(app)
    .post('/api/v1/send')
    .set('Authorization', `Bearer ${wapToken}`)
    .send({
      phone: '+94 77 123 4567',
      message: 'Order #551 confirmed!',
      idempotencyKey: 'order-551',
    });
  assert.equal(dedupRes.status, 200);
  assert.equal(dedupRes.body.deduplicated, true);
  assert.equal(dedupRes.body.messageId, sendRes.body.messageId);
  assert.equal(enqueuedJobs.length, 1);

  const msgStatus = await request(app)
    .get(`/api/v1/messages/${sendRes.body.messageId}`)
    .set('Authorization', `Bearer ${wapToken}`);
  assert.equal(msgStatus.status, 200);
  assert.equal(msgStatus.body.message.recipientPhone, '94771234567');

  const deviceStatus = await request(app)
    .get('/api/v1/device/status')
    .set('Authorization', `Bearer ${wapToken}`);
  assert.equal(deviceStatus.status, 200);
  assert.equal(deviceStatus.body.device.id, deviceId);

  const logs = await request(app)
    .get('/api/messages')
    .set('Authorization', `Bearer ${authToken}`);
  assert.equal(logs.status, 200);
  assert.equal(logs.body.messages.length, 1);

  const analytics = await request(app)
    .get('/api/analytics/overview?days=7')
    .set('Authorization', `Bearer ${authToken}`);
  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.totals.totalDevices, 1);
  assert.equal(analytics.body.totals.queued, 1);
  assert.equal(analytics.body.series.length, 7);
});
