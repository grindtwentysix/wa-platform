import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { Op } from 'sequelize';
import { BaileysAuth } from '../models/index.js';

export async function useDatabaseAuthState(deviceId) {
  const id = Number(deviceId);

  const readData = async (keyId) => {
    const row = await BaileysAuth.findOne({ where: { deviceId: id, keyId } });
    if (!row) return null;
    try {
      return JSON.parse(row.data, BufferJSON.reviver);
    } catch {
      return null;
    }
  };

  const writeData = async (keyId, value) => {
    const serialized = JSON.stringify(value, BufferJSON.replacer);
    await BaileysAuth.upsert({ deviceId: id, keyId, data: serialized });
  };

  const removeData = async (keyId) => {
    await BaileysAuth.destroy({ where: { deviceId: id, keyId } });
  };

  const creds = (await readData('creds')) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          if (!ids || !ids.length) return result;
          const keyIds = ids.map((item) => `${type}-${item}`);
          const rows = await BaileysAuth.findAll({
            where: { deviceId: id, keyId: { [Op.in]: keyIds } },
          });
          const byKey = new Map(rows.map((r) => [r.keyId, r.data]));

          for (const item of ids) {
            const raw = byKey.get(`${type}-${item}`);
            if (!raw) {
              result[item] = null;
              continue;
            }
            let val = JSON.parse(raw, BufferJSON.reviver);
            if (type === 'app-state-sync-key' && val) {
              val = proto.Message.AppStateSyncKeyData.fromObject(val);
            }
            result[item] = val;
          }
          return result;
        },
        set: async (data) => {
          const tasks = [];
          for (const category of Object.keys(data)) {
            for (const itemId of Object.keys(data[category])) {
              const value = data[category][itemId];
              const keyId = `${category}-${itemId}`;
              if (value) {
                tasks.push(writeData(keyId, value));
              } else {
                tasks.push(removeData(keyId));
              }
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    },
  };
}

export async function clearDatabaseAuthState(deviceId) {
  await BaileysAuth.destroy({ where: { deviceId: Number(deviceId) } });
}
