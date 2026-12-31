import { Sequelize } from 'sequelize';
import { env } from './env.js';

export function createSequelizeInstance() {
  if (env.db.dialect === 'sqlite') {
    return new Sequelize({
      dialect: 'sqlite',
      storage: env.db.storage,
      logging: env.db.logging ? console.log : false,
    });
  }

  const useSsl = process.env.DB_SSL === 'true';

  return new Sequelize(env.db.name, env.db.user, env.db.password, {
    host: env.db.host,
    port: env.db.port,
    dialect: 'mysql',
    logging: env.db.logging ? console.log : false,
    ...(useSsl
      ? {
          dialectOptions: {
            ssl: {
              minVersion: 'TLSv1.2',
              rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
            },
          },
        }
      : {}),
    pool: {
      max: 10,
      min: 1,
      acquire: 30000,
      idle: 10000,
    },
    define: {
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
    },
  });
}

export const sequelize = createSequelizeInstance();
