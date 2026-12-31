import { DataTypes } from 'sequelize';

export function defineMessageModel(sequelize) {
  return sequelize.define(
    'Message',
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      deviceId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'device_id',
      },
      apiTokenId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        field: 'api_token_id',
      },
      direction: {
        type: DataTypes.ENUM('outbound', 'inbound'),
        allowNull: false,
        defaultValue: 'outbound',
      },
      recipientPhone: {
        type: DataTypes.STRING(32),
        allowNull: false,
        field: 'recipient_phone',
      },
      recipientJid: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'recipient_jid',
      },
      messageType: {
        type: DataTypes.ENUM('text', 'image', 'document', 'video', 'audio'),
        allowNull: false,
        defaultValue: 'text',
        field: 'message_type',
      },
      body: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      mediaUrl: {
        type: DataTypes.STRING(1024),
        allowNull: true,
        field: 'media_url',
      },
      filename: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      idempotencyKey: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'idempotency_key',
      },
      status: {
        type: DataTypes.ENUM('queued', 'processing', 'sent', 'delivered', 'read', 'failed'),
        allowNull: false,
        defaultValue: 'queued',
      },
      waMessageId: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'wa_message_id',
      },
      jobId: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'job_id',
      },
      attempts: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      errorMessage: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'error_message',
      },
      queuedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'queued_at',
      },
      sentAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'sent_at',
      },
    },
    {
      tableName: 'messages',
      underscored: true,
      indexes: [
        { fields: ['device_id', 'created_at'] },
        { fields: ['status'] },
        { fields: ['wa_message_id'] },
        { fields: ['device_id', 'idempotency_key'] },
      ],
    },
  );
}
