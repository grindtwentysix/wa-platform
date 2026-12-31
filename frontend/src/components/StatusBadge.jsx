import React from 'react';

const STYLES = {
  connected: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  sent: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  delivered: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  read: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  qr: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  connecting: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  queued: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  processing: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  disconnected: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  logged_out: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const DOTS = {
  connected: 'bg-emerald-400',
  sent: 'bg-emerald-400',
  delivered: 'bg-sky-400',
  read: 'bg-indigo-400',
  qr: 'bg-amber-400 animate-pulse',
  connecting: 'bg-amber-400 animate-pulse',
  queued: 'bg-amber-400',
  processing: 'bg-sky-400 animate-pulse',
  disconnected: 'bg-slate-400',
  logged_out: 'bg-rose-400',
  failed: 'bg-rose-400',
  error: 'bg-rose-400',
};

export function StatusBadge({ status }) {
  const key = String(status || 'disconnected').toLowerCase();
  const label = key.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        STYLES[key] || STYLES.disconnected
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[key] || DOTS.disconnected}`} />
      {label}
    </span>
  );
}
