import React, { useState } from 'react';
import { X, Copy, Check, Smartphone, Terminal } from 'lucide-react';

export function PairModal({ gateway, pairing, onClose }) {
  const [copied, setCopied] = useState('');

  if (!gateway || !pairing) return null;

  const copy = (text, label) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-sky-400" />
            <div>
              <h3 className="text-base font-semibold text-white">Pair Android SIM Device</h3>
              <p className="text-xs text-slate-400">{gateway.name} · SIM Slot {gateway.simSlot + 1}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="flex flex-col items-center text-center">
            <div className="bg-white p-3 rounded-2xl shadow-lg">
              <img src={pairing.qrDataUrl} alt="Android Pairing QR" className="w-56 h-56 object-contain" />
            </div>
            <p className="text-xs text-slate-400 mt-3 max-w-sm">
              Scan this QR code in your Android SMS Agent app, or run the 1-line Termux agent below on any Android phone with a SIM card.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                Quick Start via Termux + Termux:API (Zero Compile)
              </span>
              <button
                onClick={() => copy(pairing.termuxCommand, 'cmd')}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
              >
                {copied === 'cmd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'cmd' ? 'Copied' : 'Copy Command'}
              </button>
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-emerald-300 overflow-x-auto font-mono">
              {pairing.termuxCommand}
            </pre>
            <p className="text-[11px] text-slate-400">
              Install <strong>Termux</strong> and <strong>Termux:API</strong> from F-Droid, grant SMS permission to Termux:API, and paste this command. Replace <code>localhost</code> with your PC/VPS IP on the phone.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Agent Key (Shown Once)</span>
              <button
                onClick={() => copy(pairing.agentKey, 'key')}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
              >
                {copied === 'key' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'key' ? 'Copied' : 'Copy Key'}
              </button>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-amber-300 break-all">
              {pairing.agentKey}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
