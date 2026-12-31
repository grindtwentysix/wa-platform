import React from 'react';

export function ApiDocsPage() {
  const origin = `${window.location.origin}${(import.meta.env.BASE_URL || '/').replace(/\/$/, '')}`;

  const curlSingle = `curl -X POST "${origin}/api/v1/send" \\
  -H "Authorization: Bearer sms_YOUR_GATEWAY_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "phone": "+94751631755",
    "message": "Your order #1042 has been dispatched!",
    "idempotencyKey": "order-1042"
  }'`;

  const curlBulk = `curl -X POST "${origin}/api/v1/send-bulk" \\
  -H "Authorization: Bearer sms_YOUR_GATEWAY_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "recipients": ["+94751631755", "+94771234567"],
    "message": "Holiday promo: 15% off today!"
  }'`;

  const phpSnippet = `<?php
$ch = curl_init("${origin}/api/v1/send");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer sms_YOUR_GATEWAY_TOKEN",
    "Content-Type: application/json"
  ],
  CURLOPT_POSTFIELDS => json_encode([
    "phone" => "+94751631755",
    "message" => "Invoice #FM-1001 confirmed. Total: LKR 14,500."
  ])
]);
$response = curl_exec($ch);
curl_close($ch);`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">SMS REST API Documentation</h1>
        <p className="text-sm text-slate-400">Connect your POS, WooCommerce, Perfuma, or PHP apps using per-gateway <code className="text-sky-400">sms_</code> tokens</p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-white">1. Send Single SMS (<code className="text-sky-400">POST /api/v1/send</code>)</h2>
        <pre className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-emerald-300 overflow-x-auto font-mono">{curlSingle}</pre>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-white">2. Send Bulk SMS (<code className="text-sky-400">POST /api/v1/send-bulk</code>)</h2>
        <pre className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-sky-300 overflow-x-auto font-mono">{curlBulk}</pre>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-white">3. PHP / POS / WordPress Example</h2>
        <pre className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-amber-200 overflow-x-auto font-mono">{phpSnippet}</pre>
      </div>
    </div>
  );
}
