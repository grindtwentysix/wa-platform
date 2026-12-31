import { DataTypes } from 'sequelize';

export function defineDeviceModel(sequelize) {
  return sequelize.define(
    'Device',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'user_id',
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      description: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      phoneNumber: {
        type: DataTypes.STRING(32),
        allowNull: true,
        field: 'phone_number',
      },
      jid: {
        type: DataTypes.STRING(128),
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM('disconnected', 'connecting', 'qr', 'connected', 'logged_out', 'error'),
        allowNull: false,
        defaultValue: 'disconnected',
      },
      lastError: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'last_error',
      },
      minDelayMs: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 1500,
        field: 'min_delay_ms',
      },
      maxDelayMs: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 3500,
        field: 'max_delay_ms',
      },
      dailyLimit: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 1000,
        field: 'daily_limit',
      },
      webhookUrl: {
        type: DataTypes.STRING(512),
        allowNull: true,
        field: 'webhook_url',
      },
      webhookSecret: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'webhook_secret',
      },
      lastConnectedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'last_connected_at',
      },
    },
    {
      tableName: 'devices',
      underscored: true,
    },
  );
}
