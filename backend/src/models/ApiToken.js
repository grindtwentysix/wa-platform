import { DataTypes } from 'sequelize';

export function defineApiTokenModel(sequelize) {
  return sequelize.define(
    'ApiToken',
    {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      deviceId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'device_id',
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: 'Default Token',
      },
      tokenPrefix: {
        type: DataTypes.STRING(24),
        allowNull: false,
        field: 'token_prefix',
      },
      tokenHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
        field: 'token_hash',
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        field: 'is_active',
      },
      lastUsedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'last_used_at',
      },
      revokedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'revoked_at',
      },
    },
    {
      tableName: 'api_tokens',
      underscored: true,
      indexes: [
        { fields: ['device_id'] },
        { unique: true, fields: ['token_hash'] },
      ],
    },
  );
}
