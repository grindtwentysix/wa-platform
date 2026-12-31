import crypto from 'node:crypto';

export const TOKEN_PREFIX = 'wap_';

export function generateApiToken() {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const plainToken = `${TOKEN_PREFIX}${randomPart}`;
  const tokenHash = hashApiToken(plainToken);
  const tokenPrefix = `${plainToken.slice(0, 12)}...${plainToken.slice(-4)}`;

  return { plainToken, tokenHash, tokenPrefix };
}

export function hashApiToken(plainToken) {
  return crypto.createHash('sha256').update(String(plainToken)).digest('hex');
}

export function extractBearerOrApiToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (candidate) return candidate;
  }

  const headerKey = req.headers['x-api-key'] || req.headers['x-wap-token'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }

  if (req.body && typeof req.body.token === 'string' && req.body.token.trim()) {
    return req.body.token.trim();
  }

  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  return null;
}
