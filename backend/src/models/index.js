import bcrypt from 'bcrypt';
import { sequelize } from '../config/database.js';
import { env } from '../config/env.js';
import { defineUserModel } from './User.js';
import { defineDeviceModel } from './Device.js';
import { defineApiTokenModel } from './ApiToken.js';
import { defineMessageModel } from './Message.js';
import { defineBaileysAuthModel } from './BaileysAuth.js';

export const User = defineUserModel(sequelize);
export const Device = defineDeviceModel(sequelize);
export const ApiToken = defineApiTokenModel(sequelize);
export const Message = defineMessageModel(sequelize);
export const BaileysAuth = defineBaileysAuthModel(sequelize);

User.hasMany(Device, { foreignKey: 'userId', as: 'devices', onDelete: 'CASCADE' });
Device.belongsTo(User, { foreignKey: 'userId', as: 'owner' });

Device.hasMany(ApiToken, { foreignKey: 'deviceId', as: 'tokens', onDelete: 'CASCADE' });
ApiToken.belongsTo(Device, { foreignKey: 'deviceId', as: 'device' });

Device.hasMany(Message, { foreignKey: 'deviceId', as: 'messages', onDelete: 'CASCADE' });
Message.belongsTo(Device, { foreignKey: 'deviceId', as: 'device' });

ApiToken.hasMany(Message, { foreignKey: 'apiTokenId', as: 'messages', onDelete: 'SET NULL' });
Message.belongsTo(ApiToken, { foreignKey: 'apiTokenId', as: 'apiToken' });

export async function ensureSeedAdmin() {
  const count = await User.count();
  if (count > 0) return null;

  const passwordHash = await bcrypt.hash(env.seedAdmin.password, 12);
  const admin = await User.create({
    name: env.seedAdmin.name,
    email: env.seedAdmin.email.toLowerCase(),
    passwordHash,
    role: 'admin',
  });
  console.log(`[Seed] Created initial admin user: ${admin.email}`);
  return admin;
}

export async function initDatabase({ alter = false, force = false, seed = true } = {}) {
  await sequelize.authenticate();
  await sequelize.sync({ alter, force });
  if (seed) {
    await ensureSeedAdmin();
  }
}

export { sequelize };
