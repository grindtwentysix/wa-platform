import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function LogsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, refetch, isFetching } = useQuery({
    queryKey: ['sms-messages', search, status, page],
    queryFn: () => api.listMessages({ search, status, page, limit: 25 }),
    refetchInterval: 6000,
  });

  const retryMut = useMutation({
    mutationFn: api.retryMessage,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sms-messages'] }),
  });

  const messages = data?.messages || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">SMS Message Logs</h1>
          <p className="text-sm text-slate-400">Audit outbound &amp; inbound SMS delivery status and retry failures</p>
        </div>
        <button
          onClick={() => refetch()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search phone number or message text..."
          className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
        />
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
        >
          <option value="">All Statuses</option>
          <option value="queued">Queued</option>
          <option value="dispatched">Sent to Phone</option>
          <option value="sent">Sent</option>
          <option value="delivered">Delivered</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-400 border-b border-slate-800">
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Gateway</th>
                <th className="px-5 py-3">Phone</th>
                <th className="px-5 py-3">Message</th>
                <th className="px-5 py-3">Seg</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {messages.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400 text-xs">No SMS messages logged yet.</td></tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3 text-xs text-slate-400 whitespace-nowrap">{new Date(m.createdAt).toLocaleString()}</td>
                    <td className="px-5 py-3 text-xs text-slate-200">{m.gateway?.name || `#${m.gatewayId}`}</td>
                    <td className="px-5 py-3 font-mono text-xs text-white">+{m.recipientPhone}</td>
                    <td className="px-5 py-3 max-w-md">
                      <div className="text-xs text-slate-200 truncate" title={m.body}>{m.body}</div>
                      {m.errorMessage && <div className="text-[11px] text-rose-400 mt-0.5 truncate">{m.errorMessage}</div>}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-400">{m.segments}</td>
                    <td className="px-5 py-3"><StatusBadge status={m.status} /></td>
                    <td className="px-5 py-3 text-right">
                      {m.status === 'failed' && (
                        <button
                          onClick={() => retryMut.mutate(m.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-sky-300"
                        >
                          <RotateCcw className="h-3 w-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>Total: {pagination.total} messages</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 rounded-lg bg-slate-800 disabled:opacity-40">Prev</button>
            <span>Page {pagination.page} / {pagination.totalPages}</span>
            <button disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 rounded-lg bg-slate-800 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}
