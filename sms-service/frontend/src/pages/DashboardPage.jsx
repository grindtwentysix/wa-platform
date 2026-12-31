import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Radio, Send, CheckCircle2, AlertTriangle, Layers } from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function DashboardPage() {
  const [days, setDays] = useState(7);
  const { data, isLoading } = useQuery({
    queryKey: ['sms-analytics', days],
    queryFn: () => api.getAnalytics(days),
    refetchInterval: 10000,
  });

  const totals = data?.totals || {};
  const series = data?.series || [];
  const perGateway = data?.perGateway || [];

  const cards = [
    { label: 'Active Gateways', value: `${totals.onlineGateways || 0} / ${totals.totalGateways || 0}`, icon: Radio, color: 'text-sky-400' },
    { label: 'SMS Sent / Delivered', value: totals.sent || 0, sub: `${totals.delivered || 0} confirmed delivered`, icon: CheckCircle2, color: 'text-emerald-400' },
    { label: 'Queued / Failed', value: `${totals.queued || 0} / ${totals.failed || 0}`, sub: `${totals.successRate ?? 100}% delivery rate`, icon: AlertTriangle, color: 'text-amber-400' },
    { label: 'Total SMS Segments', value: totals.totalSegments || 0, sub: `${totals.inbound || 0} inbound received`, icon: Layers, color: 'text-indigo-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">SMS Gateway Overview</h1>
          <p className="text-sm text-slate-400">Real-time throughput across Android SIMs and SMS providers</p>
        </div>
        <div className="flex gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${days === d ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(({ label, value, sub, icon: Icon, color }) => (
          <div key={label} className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-400">{label}</span>
              <Icon className={`h-4 w-4 ${color}`} />
            </div>
            <div className="text-2xl font-bold text-white">{isLoading ? '—' : value}</div>
            {sub && <div className="text-xs text-slate-400 mt-1">{sub}</div>}
          </div>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-white">SMS Traffic ({days} Days)</h2>
            <p className="text-xs text-slate-400">Sent vs. failed outbound SMS volume</p>
          </div>
          <Send className="h-4 w-4 text-sky-400" />
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
              <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 12 }} />
              <Area type="monotone" dataKey="sent" stroke="#38bdf8" fill="#0ea5e9" fillOpacity={0.2} name="Sent" />
              <Area type="monotone" dataKey="failed" stroke="#fb7185" fill="#f43f5e" fillOpacity={0.18} name="Failed" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="text-base font-semibold text-white">Gateway Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-400 border-b border-slate-800">
                <th className="px-6 py-3">Gateway</th>
                <th className="px-6 py-3">Type</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Sent</th>
                <th className="px-6 py-3 text-right">Queued</th>
                <th className="px-6 py-3 text-right">Failed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {perGateway.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400 text-xs">
                    No SMS gateways configured yet. Go to <strong>SIMs &amp; Gateways</strong> to add one.
                  </td>
                </tr>
              ) : (
                perGateway.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-800/30">
                    <td className="px-6 py-3.5 font-medium text-white">{g.name}</td>
                    <td className="px-6 py-3.5 text-slate-300 font-mono text-xs">{g.type}</td>
                    <td className="px-6 py-3.5"><StatusBadge status={g.status} /></td>
                    <td className="px-6 py-3.5 text-right text-emerald-400 font-semibold">{g.sent}</td>
                    <td className="px-6 py-3.5 text-right text-amber-400">{g.queued}</td>
                    <td className="px-6 py-3.5 text-right text-rose-400">{g.failed}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
