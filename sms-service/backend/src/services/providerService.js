export class PermanentSmsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PermanentSmsError';
    this.permanent = true;
  }
}

export function parseGatewayConfig(gateway) {
  if (!gateway?.configJson) return {};
  try {
    return JSON.parse(gateway.configJson);
  } catch {
    return {};
  }
}

async function fetchJsonOrText(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON provider response
    }
    return { ok: res.ok, status: res.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendViaHttpProvider(gateway, message) {
  const cfg = parseGatewayConfig(gateway);
  const toDigits = message.recipientPhone;
  const toE164 = `+${toDigits}`;
  const senderId = message.senderId || gateway.senderId || cfg.senderId || 'SMS';
  const body = message.body;

  if (gateway.type === 'mock') {
    return {
      providerMessageId: `mock_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      status: 'delivered',
    };
  }

  if (gateway.type === 'notify_lk') {
    if (!cfg.userId || !cfg.apiKey) {
      throw new PermanentSmsError('Notify.lk requires userId and apiKey in gateway config');
    }
    const params = new URLSearchParams({
      user_id: String(cfg.userId),
      api_key: String(cfg.apiKey),
      sender_id: senderId,
      to: toDigits,
      message: body,
    });
    const res = await fetchJsonOrText(`https://app.notify.lk/api/v1/send?${params.toString()}`, { method: 'POST' });
    if (!res.ok || (res.json && res.json.status && res.json.status !== 'success')) {
      throw new Error(res.json?.data || res.text || `Notify.lk HTTP ${res.status}`);
    }
    return { providerMessageId: String(res.json?.data || `notifylk_${Date.now()}`), status: 'sent' };
  }

  if (gateway.type === 'text_lk') {
    if (!cfg.apiToken) {
      throw new PermanentSmsError('Text.lk requires apiToken in gateway config');
    }
    const res = await fetchJsonOrText('https://app.text.lk/api/v3/sms/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        recipient: toDigits,
        sender_id: senderId,
        type: 'plain',
        message: body,
      }),
    });
    if (!res.ok || res.json?.status === 'error') {
      throw new Error(res.json?.message || res.text || `Text.lk HTTP ${res.status}`);
    }
    return { providerMessageId: String(res.json?.data?.uid || `textlk_${Date.now()}`), status: 'sent' };
  }

  if (gateway.type === 'dialog_esms') {
    if (!cfg.esmsqk && !cfg.apiKey) {
      throw new PermanentSmsError('Dialog eSMS requires esmsqk key in gateway config');
    }
    const key = cfg.esmsqk || cfg.apiKey;
    const params = new URLSearchParams({
      esmsqk: String(key),
      list: toDigits,
      source_address: senderId,
      message: body,
    });
    const url = cfg.endpoint || `https://e-sms.dialog.lk/api/v1/message-via-url/create/url-campaign?${params.toString()}`;
    const res = await fetchJsonOrText(url, { method: 'GET' });
    if (!res.ok || (res.text && !res.text.trim().startsWith('1'))) {
      throw new Error(`Dialog eSMS error (${res.status}): ${res.text.slice(0, 180)}`);
    }
    return { providerMessageId: `dialog_${Date.now()}`, status: 'sent' };
  }

  if (gateway.type === 'twilio') {
    if (!cfg.accountSid || !cfg.authToken || !cfg.fromNumber) {
      throw new PermanentSmsError('Twilio requires accountSid, authToken, and fromNumber');
    }
    const creds = Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString('base64');
    const form = new URLSearchParams({ To: toE164, From: cfg.fromNumber, Body: body });
    const res = await fetchJsonOrText(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${creds}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );
    if (!res.ok) {
      throw new Error(res.json?.message || res.text || `Twilio HTTP ${res.status}`);
    }
    return { providerMessageId: String(res.json?.sid || `twilio_${Date.now()}`), status: 'sent' };
  }

  if (gateway.type === 'http_custom') {
    if (!cfg.url) throw new PermanentSmsError('Custom HTTP gateway requires a target URL');
    const method = (cfg.method || 'POST').toUpperCase();
    const headers = { 'Content-Type': 'application/json', ...(cfg.headers || {}) };
    if (cfg.bearerToken) headers.Authorization = `Bearer ${cfg.bearerToken}`;
    const payload = { to: toE164, phone: toDigits, senderId, message: body, messageId: message.id };
    const res = await fetchJsonOrText(cfg.url, {
      method,
      headers,
      ...(method !== 'GET' ? { body: JSON.stringify(payload) } : {}),
    });
    if (!res.ok) throw new Error(res.json?.message || res.text || `Custom HTTP ${res.status}`);
    return { providerMessageId: String(res.json?.id || res.json?.messageId || `http_${Date.now()}`), status: 'sent' };
  }

  throw new PermanentSmsError(`Unsupported provider type: ${gateway.type}`);
}
