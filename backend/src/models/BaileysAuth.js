import { DataTypes } from 'sequelize';

export function defineBaileysAuthModel(sequelize) {
  return sequelize.define(
    'BaileysAuth',
    {
      deviceId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        primaryKey: true,
        field: 'device_id',
      },
      keyId: {
        type: DataTypes.STRING(191),
        allowNull: false,
        primaryKey: true,
        field: 'key_id',
      },
      data: {
        type: DataTypes.TEXT('long'),
        allowNull: false,
      },
    },
    {
      tableName: 'baileys_auth',
      underscored: true,
      timestamps: true,
    },
  );
}
