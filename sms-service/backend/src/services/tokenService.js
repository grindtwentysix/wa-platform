import crypto from 'node:crypto';

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateApiToken() {
  const secret = crypto.randomBytes(24).toString('hex');
  const plainToken = `sms_${secret}`;
  return {
    plainToken,
    tokenPrefix: `${plainToken.slice(0, 12)}...${plainToken.slice(-4)}`,
    tokenHash: hashToken(plainToken),
  };
}

export function generateAgentKey() {
  const secret = crypto.randomBytes(20).toString('hex');
  const plainKey = `agt_${secret}`;
  return {
    plainKey,
    keyPrefix: `${plainKey.slice(0, 12)}...${plainKey.slice(-4)}`,
    keyHash: hashToken(plainKey),
  };
}
