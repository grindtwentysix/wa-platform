import crypto from 'node:crypto';

export async function dispatchWebhook(gateway, event, data) {
  if (!gateway?.webhookUrl) return;
  const payload = JSON.stringify({
    event,
    gatewayId: gateway.id,
    gatewayName: gateway.name,
    timestamp: new Date().toISOString(),
    data,
  });

  const headers = { 'Content-Type': 'application/json', 'X-SMS-Platform-Event': event };
  if (gateway.webhookSecret) {
    headers['X-SMS-Platform-Signature'] = crypto
      .createHmac('sha256', gateway.webhookSecret)
      .update(payload)
      .digest('hex');
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    await fetch(gateway.webhookUrl, { method: 'POST', headers, body: payload, signal: controller.signal });
    clearTimeout(timer);
  } catch (err) {
    console.warn(`[Webhook] Delivery failed for gateway ${gateway.id}: ${err.message}`);
  }
}
