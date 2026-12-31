import React, { useEffect, useState } from 'react';
import { X, RefreshCw, CheckCircle2, Loader2 } from 'lucide-react';
import { api, getAuthToken } from '../api/client.js';
import { StatusBadge } from './StatusBadge.jsx';

export function QrModal({ device, onClose, onConnected }) {
  const [status, setStatus] = useState(device?.status || 'connecting');
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState(device?.phoneNumber || null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!device) return undefined;

    let cancelled = false;
    const token = getAuthToken();
    const es = new EventSource(`/api/devices/${device.id}/events?token=${encodeURIComponent(token || '')}`);

    es.onmessage = (event) => {
      if (cancelled) return;
      try {
        const data = JSON.parse(event.data);
        if (data.status) setStatus(data.status);
        if (data.qrDataUrl) setQrDataUrl(data.qrDataUrl);
        if (data.phoneNumber) setPhoneNumber(data.phoneNumber);
        if (data.error) setError(data.error);
        if (data.status === 'connected') {
          setQrDataUrl(null);
          onConnected?.();
        }
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      if (!cancelled) {
        setError('Event stream reconnecting...');
      }
    };

    api.connectDevice(device.id).catch((err) => {
      if (!cancelled) setError(err.message);
    });

    return () => {
      cancelled = true;
      es.close();
    };
  }, [device?.id]);

  if (!device) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Link WhatsApp Device</h3>
            <p className="text-xs text-slate-400">{device.name}</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center text-center space-y-4">
          <StatusBadge status={status} />

          {status === 'connected' ? (
            <div className="py-8 flex flex-col items-center space-y-3">
              <CheckCircle2 className="h-14 w-14 text-emerald-400" />
              <div className="text-lg font-semibold text-white">Device Connected!</div>
              {phoneNumber && (
                <div className="text-sm text-slate-300 font-mono">+{phoneNumber}</div>
              )}
              <button
                onClick={onClose}
                className="mt-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white"
              >
                Done
              </button>
            </div>
          ) : qrDataUrl ? (
            <>
              <div className="bg-white p-3 rounded-2xl shadow-lg">
                <img src={qrDataUrl} alt="WhatsApp QR Code" className="w-64 h-64 object-contain" />
              </div>
              <ol className="text-xs text-slate-400 text-left space-y-1.5 max-w-xs">
                <li>1. Open WhatsApp on your phone.</li>
                <li>2. Tap <strong className="text-slate-200">Settings / Menu &rarr; Linked Devices</strong>.</li>
                <li>3. Tap <strong className="text-slate-200">Link a Device</strong> and scan this QR code.</li>
              </ol>
            </>
          ) : (
            <div className="py-12 flex flex-col items-center space-y-3">
              <Loader2 className="h-10 w-10 text-emerald-400 animate-spin" />
              <p className="text-sm text-slate-400">Waiting for QR code from Baileys worker...</p>
            </div>
          )}

          {error && <p className="text-xs text-amber-400">{error}</p>}
        </div>

        <div className="px-6 py-3 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between">
          <button
            onClick={() => {
              setError(null);
              api.connectDevice(device.id).catch((err) => setError(err.message));
            }}
            className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh QR
          </button>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
