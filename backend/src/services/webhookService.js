import crypto from 'node:crypto';

export async function dispatchWebhook(device, eventType, payload) {
  if (!device?.webhookUrl) return;

  const body = JSON.stringify({
    event: eventType,
    deviceId: device.id,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'WA-Platform-Webhook/1.0',
    'X-WA-Event': eventType,
  };

  if (device.webhookSecret) {
    const signature = crypto
      .createHmac('sha256', device.webhookSecret)
      .update(body)
      .digest('hex');
    headers['X-WA-Signature'] = `sha256=${signature}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(device.webhookUrl, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      console.warn(`[Webhook] ${device.webhookUrl} responded with ${res.status}`);
    }
  } catch (err) {
    console.warn(`[Webhook] Failed delivering ${eventType} to ${device.webhookUrl}:`, err.message);
  }
}
