import { DataTypes } from 'sequelize';
import bcrypt from 'bcrypt';
import { sequelize } from '../config/database.js';
import { env } from '../config/env.js';

export const User = sequelize.define(
  'User',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    email: { type: DataTypes.STRING(190), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(255), allowNull: false, field: 'password_hash' },
    role: { type: DataTypes.ENUM('admin', 'operator'), allowNull: false, defaultValue: 'admin' },
    totpSecret: { type: DataTypes.STRING(128), allowNull: true, field: 'totp_secret' },
    totpEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'totp_enabled' },
  },
  { tableName: 'users', underscored: true },
);

export const SmsGateway = sequelize.define(
  'SmsGateway',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false, field: 'user_id' },
    name: { type: DataTypes.STRING(120), allowNull: false },
    description: { type: DataTypes.STRING(255), allowNull: true },
    type: {
      type: DataTypes.ENUM('android_sim', 'notify_lk', 'text_lk', 'dialog_esms', 'twilio', 'http_custom', 'mock'),
      allowNull: false,
      defaultValue: 'android_sim',
    },
    status: {
      type: DataTypes.ENUM('online', 'offline', 'ready', 'error'),
      allowNull: false,
      defaultValue: 'offline',
    },
    phoneNumber: { type: DataTypes.STRING(40), allowNull: true, field: 'phone_number' },
    senderId: { type: DataTypes.STRING(40), allowNull: true, field: 'sender_id' },
    simSlot: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'sim_slot' },
    // Agent authentication secret hash for Android SIM devices
    agentKeyPrefix: { type: DataTypes.STRING(24), allowNull: true, field: 'agent_key_prefix' },
    agentKeyHash: { type: DataTypes.STRING(128), allowNull: true, field: 'agent_key_hash' },
    // Provider JSON config (credentials/URLs/headers)
    configJson: { type: DataTypes.TEXT, allowNull: true, field: 'config_json' },
    // Telemetry for Android SIM devices
    batteryLevel: { type: DataTypes.INTEGER, allowNull: true, field: 'battery_level' },
    carrierName: { type: DataTypes.STRING(80), allowNull: true, field: 'carrier_name' },
    deviceModel: { type: DataTypes.STRING(120), allowNull: true, field: 'device_model' },
    lastSeenAt: { type: DataTypes.DATE, allowNull: true, field: 'last_seen_at' },
    lastError: { type: DataTypes.TEXT, allowNull: true, field: 'last_error' },
    // Pacing, limits & failover
    minDelayMs: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1500, field: 'min_delay_ms' },
    maxDelayMs: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3000, field: 'max_delay_ms' },
    dailyLimit: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 500, field: 'daily_limit' },
    fallbackGatewayId: { type: DataTypes.INTEGER, allowNull: true, field: 'fallback_gateway_id' },
    webhookUrl: { type: DataTypes.STRING(512), allowNull: true, field: 'webhook_url' },
    webhookSecret: { type: DataTypes.STRING(128), allowNull: true, field: 'webhook_secret' },
  },
  { tableName: 'sms_gateways', underscored: true },
);

export const ApiToken = sequelize.define(
  'ApiToken',
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    gatewayId: { type: DataTypes.INTEGER, allowNull: false, field: 'gateway_id' },
    name: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'Default Token' },
    tokenPrefix: { type: DataTypes.STRING(24), allowNull: false, field: 'token_prefix' },
    tokenHash: { type: DataTypes.STRING(128), allowNull: false, unique: true, field: 'token_hash' },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' },
    lastUsedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_used_at' },
    revokedAt: { type: DataTypes.DATE, allowNull: true, field: 'revoked_at' },
  },
  { tableName: 'api_tokens', underscored: true },
);

export const SmsMessage = sequelize.define(
  'SmsMessage',
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    gatewayId: { type: DataTypes.INTEGER, allowNull: false, field: 'gateway_id' },
    apiTokenId: { type: DataTypes.INTEGER, allowNull: true, field: 'api_token_id' },
    direction: { type: DataTypes.ENUM('outbound', 'inbound'), allowNull: false, defaultValue: 'outbound' },
    recipientPhone: { type: DataTypes.STRING(40), allowNull: false, field: 'recipient_phone' },
    senderId: { type: DataTypes.STRING(40), allowNull: true, field: 'sender_id' },
    body: { type: DataTypes.TEXT, allowNull: false },
    segments: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    status: {
      type: DataTypes.ENUM('queued', 'dispatched', 'processing', 'sent', 'delivered', 'failed'),
      allowNull: false,
      defaultValue: 'queued',
    },
    providerMessageId: { type: DataTypes.STRING(190), allowNull: true, field: 'provider_message_id' },
    idempotencyKey: { type: DataTypes.STRING(128), allowNull: true, field: 'idempotency_key' },
    jobId: { type: DataTypes.STRING(128), allowNull: true, field: 'job_id' },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
    queuedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'queued_at' },
    sentAt: { type: DataTypes.DATE, allowNull: true, field: 'sent_at' },
    deliveredAt: { type: DataTypes.DATE, allowNull: true, field: 'delivered_at' },
  },
  {
    tableName: 'sms_messages',
    underscored: true,
    indexes: [
      { fields: ['gateway_id', 'status'] },
      { fields: ['recipient_phone'] },
      { fields: ['created_at'] },
      { unique: true, fields: ['gateway_id', 'idempotency_key'] },
    ],
  },
);

User.hasMany(SmsGateway, { foreignKey: 'userId', as: 'gateways', onDelete: 'CASCADE' });
SmsGateway.belongsTo(User, { foreignKey: 'userId', as: 'owner' });

SmsGateway.hasMany(ApiToken, { foreignKey: 'gatewayId', as: 'tokens', onDelete: 'CASCADE' });
ApiToken.belongsTo(SmsGateway, { foreignKey: 'gatewayId', as: 'gateway' });

SmsGateway.hasMany(SmsMessage, { foreignKey: 'gatewayId', as: 'messages', onDelete: 'CASCADE' });
SmsMessage.belongsTo(SmsGateway, { foreignKey: 'gatewayId', as: 'gateway' });

ApiToken.hasMany(SmsMessage, { foreignKey: 'apiTokenId', as: 'messages', onDelete: 'SET NULL' });
SmsMessage.belongsTo(ApiToken, { foreignKey: 'apiTokenId', as: 'apiToken' });

export async function initDatabase({ seed = true } = {}) {
  await sequelize.authenticate();
  await sequelize.sync();

  if (seed) {
    const count = await User.count();
    if (count === 0) {
      const passwordHash = await bcrypt.hash(env.seedAdmin.password, 12);
      await User.create({
        name: env.seedAdmin.name,
        email: env.seedAdmin.email.toLowerCase(),
        passwordHash,
        role: 'admin',
      });
      console.log(`[Seed] Created initial admin user: ${env.seedAdmin.email}`);
    }
  }
}

export { sequelize };
