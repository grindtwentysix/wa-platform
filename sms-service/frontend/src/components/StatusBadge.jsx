import React from 'react';

const STYLES = {
  online: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  ready: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  offline: 'bg-slate-700/60 text-slate-300 border-slate-600/50',
  error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  sent: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  delivered: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  queued: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  dispatched: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  processing: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const LABELS = {
  online: 'Online',
  ready: 'API Ready',
  offline: 'Offline',
  error: 'Error',
  sent: 'Sent',
  delivered: 'Delivered',
  queued: 'Queued',
  dispatched: 'Sent to Phone',
  processing: 'Sending',
  failed: 'Failed',
};

export function StatusBadge({ status }) {
  const cls = STYLES[status] || STYLES.offline;
  const label = LABELS[status] || status;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
