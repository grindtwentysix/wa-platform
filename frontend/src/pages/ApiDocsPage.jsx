import React from 'react';

export function ApiDocsPage() {
  const baseUrl = window.location.origin;

  const curlExample = `curl -X POST "${baseUrl}/api/v1/send" \\
  -H "Authorization: Bearer wap_YOUR_DEVICE_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "phone": "+94771234567",
    "message": "Your order #1042 has been confirmed!",
    "idempotencyKey": "order-1042"
  }'`;

  const phpExample = `<?php
$ch = curl_init("${baseUrl}/api/v1/send");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Authorization: Bearer wap_YOUR_DEVICE_TOKEN",
        "Content-Type: application/json"
    ],
    CURLOPT_POSTFIELDS => json_encode([
        "phone" => "94771234567",
        "message" => "Thank you for shopping with us!"
    ])
]);
$response = curl_exec($ch);
curl_close($ch);`;

  const nodeExample = `const res = await fetch("${baseUrl}/api/v1/send", {
  method: "POST",
  headers: {
    "Authorization": "Bearer wap_YOUR_DEVICE_TOKEN",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    phone: "+94771234567",
    message: "Invoice attached",
    mediaUrl: "https://example.com/invoice.pdf",
    mediaType: "document",
    filename: "invoice-1042.pdf",
  }),
});
const data = await res.json();`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">API Reference</h1>
        <p className="text-sm text-slate-400">
          Send WhatsApp messages from any backend, POS system, or e-commerce store via <code className="text-emerald-400">POST /api/v1/send</code>
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Endpoints</h2>
        <div className="space-y-2 text-sm font-mono">
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-emerald-400 font-bold mr-2">POST</span>
            <span className="text-slate-200">/api/v1/send</span>
            <span className="text-slate-500 ml-3 font-sans text-xs">Queue a text or media WhatsApp message</span>
          </div>
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-sky-400 font-bold mr-2">GET</span>
            <span className="text-slate-200">/api/v1/messages/:id</span>
            <span className="text-slate-500 ml-3 font-sans text-xs">Check delivery status (queued/sent/delivered/read/failed)</span>
          </div>
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-sky-400 font-bold mr-2">GET</span>
            <span className="text-slate-200">/api/v1/device/status</span>
            <span className="text-slate-500 ml-3 font-sans text-xs">Check linked device health and Redis queue depth</span>
          </div>
        </div>
      </div>

      {[
        { title: 'cURL', code: curlExample },
        { title: 'PHP (POS / WooCommerce / Custom PHP)', code: phpExample },
        { title: 'Node.js (with PDF / Image Attachment)', code: nodeExample },
      ].map((block) => (
        <div key={block.title} className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-white">{block.title}</h3>
          <pre className="rounded-lg bg-slate-950 border border-slate-800 p-4 text-xs text-emerald-300 overflow-x-auto">
            <code>{block.code}</code>
          </pre>
        </div>
      ))}
    </div>
  );
}
