import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Smartphone, Send, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function DashboardPage() {
  const [days, setDays] = useState(7);

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', days],
    queryFn: () => api.getAnalytics(days),
    refetchInterval: 15000,
  });

  const totals = data?.totals || {};
  const series = data?.series || [];
  const perDevice = data?.perDevice || [];

  const cards = [
    {
      label: 'Connected Devices',
      value: `${totals.connectedDevices ?? 0} / ${totals.totalDevices ?? 0}`,
      icon: Smartphone,
      accent: 'text-emerald-400',
    },
    {
      label: `Sent (${days}d)`,
      value: totals.sent ?? 0,
      icon: Send,
      accent: 'text-sky-400',
    },
    {
      label: 'Success Rate',
      value: `${totals.successRate ?? 100}%`,
      icon: CheckCircle2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Queued / Failed',
      value: `${totals.queued ?? 0} / ${totals.failed ?? 0}`,
      icon: (totals.failed ?? 0) > 0 ? AlertTriangle : Clock,
      accent: (totals.failed ?? 0) > 0 ? 'text-rose-400' : 'text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Gateway Overview</h1>
          <p className="text-sm text-slate-400">Real-time WhatsApp device health and message throughput</p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                days === d ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {d} Days
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-xs font-medium text-slate-400">{card.label}</p>
                <p className="mt-2 text-2xl font-bold text-white">
                  {isLoading ? '—' : card.value}
                </p>
              </div>
              <div className={`p-2.5 rounded-lg bg-slate-800/80 ${card.accent}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Message Volume</h2>
            <p className="text-xs text-slate-400">Daily outbound sent vs. failed vs. inbound messages</p>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
              <defs>
                <linearGradient id="sentGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="failedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="sent"
                name="Sent"
                stroke="#10b981"
                fill="url(#sentGrad)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="failed"
                name="Failed"
                stroke="#f43f5e"
                fill="url(#failedGrad)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="inbound"
                name="Inbound"
                stroke="#38bdf8"
                fillOpacity={0}
                strokeWidth={1.5}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h2 className="text-base font-semibold text-white">Device Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-6 py-3">Device</th>
                <th className="px-6 py-3">Phone</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Sent</th>
                <th className="px-6 py-3 text-right">Queued</th>
                <th className="px-6 py-3 text-right">Failed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {perDevice.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                    No devices configured yet. Head to <strong>Devices &amp; QR</strong> to link your first WhatsApp number.
                  </td>
                </tr>
              ) : (
                perDevice.map((dev) => (
                  <tr key={dev.id} className="hover:bg-slate-800/30">
                    <td className="px-6 py-3.5 font-medium text-white">{dev.name}</td>
                    <td className="px-6 py-3.5 font-mono text-xs text-slate-300">
                      {dev.phoneNumber ? `+${dev.phoneNumber}` : 'Unlinked'}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={dev.status} />
                    </td>
                    <td className="px-6 py-3.5 text-right text-emerald-400 font-medium">{dev.sent}</td>
                    <td className="px-6 py-3.5 text-right text-amber-400">{dev.queued}</td>
                    <td className="px-6 py-3.5 text-right text-rose-400">{dev.failed}</td>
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
