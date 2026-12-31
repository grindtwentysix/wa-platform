import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, QrCode, Send, Trash2, Key, Copy, Check, Battery, Smartphone, Globe } from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { PairModal } from '../components/PairModal.jsx';

const GATEWAY_TYPES = [
  { value: 'android_sim', label: 'Android Phone SIM (Self-Hosted — QR / Termux)' },
  { value: 'notify_lk', label: 'Notify.lk (Sri Lanka HTTP API)' },
  { value: 'text_lk', label: 'Text.lk (Sri Lanka HTTP API)' },
  { value: 'dialog_esms', label: 'Dialog eSMS (Sri Lanka HTTP API)' },
  { value: 'twilio', label: 'Twilio Programmable SMS' },
  { value: 'http_custom', label: 'Custom HTTP Webhook Provider' },
  { value: 'mock', label: 'Local Sandbox / Mock (Instant Test)' },
];

export function GatewaysPage() {
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [newTokenBanner, setNewTokenBanner] = useState(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [pairState, setPairState] = useState(null);
  const [testTarget, setTestTarget] = useState(null);
  const [testPhone, setTestPhone] = useState('');
  const [testBody, setTestBody] = useState('Hello from your self-hosted SMS Platform!');
  const [testFeedback, setTestFeedback] = useState('');
  const [tokenLabels, setTokenLabels] = useState({});

  // Add gateway form state
  const [form, setForm] = useState({
    name: '',
    type: 'android_sim',
    phoneNumber: '',
    senderId: '',
    simSlot: 0,
    dailyLimit: 500,
    fallbackGatewayId: '',
    config: {},
  });

  const { data } = useQuery({
    queryKey: ['sms-gateways'],
    queryFn: api.listGateways,
    refetchInterval: 5000,
  });
  const gateways = data?.gateways || [];

  const createMut = useMutation({
    mutationFn: api.createGateway,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sms-gateways'] });
      setShowAdd(false);
      if (res.initialToken) {
        setNewTokenBanner({ name: res.gateway.name, token: res.initialToken });
      }
      if (res.pairing) {
        setPairState({ gateway: res.gateway, pairing: res.pairing });
      }
      setForm({ name: '', type: 'android_sim', phoneNumber: '', senderId: '', simSlot: 0, dailyLimit: 500, fallbackGatewayId: '', config: {} });
    },
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteGateway,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sms-gateways'] }),
  });

  const pairMut = useMutation({
    mutationFn: (gw) => api.pairGateway(gw.id).then((res) => ({ gateway: res.gateway, pairing: res.pairing })),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sms-gateways'] });
      setPairState(res);
    },
  });

  const createTokenMut = useMutation({
    mutationFn: ({ gwId, name }) => api.createToken(gwId, name),
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ['sms-gateways'] });
      setNewTokenBanner({ name: vars.gwName, token: res.token });
      setTokenLabels((prev) => ({ ...prev, [vars.gwId]: '' }));
    },
  });

  const revokeTokenMut = useMutation({
    mutationFn: api.revokeToken,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sms-gateways'] }),
  });

  const testSendMut = useMutation({
    mutationFn: ({ id, phone, message }) => api.testSend(id, { phone, message }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sms-messages'] });
      setTestFeedback(`Queued (${res.segments} segment${res.segments > 1 ? 's' : ''}) · ID: ${res.messageId}`);
    },
    onError: (err) => setTestFeedback(`Error: ${err.message}`),
  });

  const setCfg = (k, v) => setForm((f) => ({ ...f, config: { ...f.config, [k]: v } }));

  const handleCreate = (e) => {
    e.preventDefault();
    createMut.mutate({
      ...form,
      fallbackGatewayId: form.fallbackGatewayId ? Number(form.fallbackGatewayId) : null,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">SIMs &amp; SMS Gateways</h1>
          <p className="text-sm text-slate-400">
            Pair Android SIM phones or connect Sri Lankan / global SMS providers behind unified <code className="text-sky-400">sms_</code> tokens
          </p>
        </div>
        <button
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-semibold text-white"
        >
          <Plus className="h-4 w-4" />
          Add Gateway / SIM
        </button>
      </div>

      {newTokenBanner && (
        <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-emerald-400 uppercase tracking-wide">
              Save your new SMS API token for {newTokenBanner.name} (shown once)
            </div>
            <div className="font-mono text-sm text-white break-all mt-1">{newTokenBanner.token}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(newTokenBanner.token);
                setCopiedToken(true);
                setTimeout(() => setCopiedToken(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedToken ? 'Copied' : 'Copy Token'}
            </button>
            <button
              onClick={() => setNewTokenBanner(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleCreate} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Add New SMS Gateway</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Gateway Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Airtel Shop SIM 1 or Dialog eSMS"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Channel Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value, config: {} })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              >
                {GATEWAY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {form.type === 'android_sim' ? 'SIM Phone Number (Optional)' : 'Sender ID / Mask'}
              </label>
              <input
                value={form.type === 'android_sim' ? form.phoneNumber : form.senderId}
                onChange={(e) =>
                  form.type === 'android_sim'
                    ? setForm({ ...form, phoneNumber: e.target.value })
                    : setForm({ ...form, senderId: e.target.value })
                }
                placeholder={form.type === 'android_sim' ? '+94751631755' : 'e.g. NotifyDEMO / MYSHOP'}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Daily Limit (SMS/day)</label>
              <input
                type="number"
                min={0}
                value={form.dailyLimit}
                onChange={(e) => setForm({ ...form, dailyLimit: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>
          </div>

          {form.type === 'android_sim' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">SIM Slot</label>
                <select
                  value={form.simSlot}
                  onChange={(e) => setForm({ ...form, simSlot: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                >
                  <option value={0}>SIM 1 (Default)</option>
                  <option value={1}>SIM 2</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Automatic Failover (If Phone Offline)</label>
                <select
                  value={form.fallbackGatewayId}
                  onChange={(e) => setForm({ ...form, fallbackGatewayId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                >
                  <option value="">None (Queue until phone reconnects)</option>
                  {gateways.filter((g) => g.type !== 'android_sim').map((g) => (
                    <option key={g.id} value={g.id}>{g.name} ({g.type})</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {form.type === 'notify_lk' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input placeholder="Notify.lk User ID" onChange={(e) => setCfg('userId', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
              <input placeholder="Notify.lk API Key" onChange={(e) => setCfg('apiKey', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
            </div>
          )}

          {form.type === 'text_lk' && (
            <input placeholder="Text.lk Bearer API Token" onChange={(e) => setCfg('apiToken', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
          )}

          {form.type === 'dialog_esms' && (
            <input placeholder="Dialog eSMS Key (esmsqk)" onChange={(e) => setCfg('esmsqk', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
          )}

          {form.type === 'twilio' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input placeholder="Account SID" onChange={(e) => setCfg('accountSid', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
              <input placeholder="Auth Token" onChange={(e) => setCfg('authToken', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
              <input placeholder="From Number (+1...)" onChange={(e) => setCfg('fromNumber', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
            </div>
          )}

          {form.type === 'http_custom' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input placeholder="Endpoint URL (https://...)" onChange={(e) => setCfg('url', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" required />
              <input placeholder="Bearer Token (Optional)" onChange={(e) => setCfg('bearerToken', e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border border-slate-700 text-xs text-slate-300">
              Cancel
            </button>
            <button type="submit" disabled={createMut.isPending} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white">
              {createMut.isPending ? 'Creating...' : 'Create Gateway'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {gateways.length === 0 ? (
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-slate-400 text-sm">
            No SMS gateways yet. Click <strong>+ Add Gateway / SIM</strong> to pair an Android SIM phone, connect Notify.lk / Dialog eSMS / Text.lk, or try the built-in Sandbox Mock gateway.
          </div>
        ) : (
          gateways.map((gw) => (
            <div key={gw.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-slate-800 flex items-center justify-center text-sky-400 shrink-0">
                    {gw.type === 'android_sim' ? <Smartphone className="h-5 w-5" /> : <Globe className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{gw.name}</div>
                    <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono text-sky-400">{gw.type}</span>
                      {gw.phoneNumber && <span>· {gw.phoneNumber}</span>}
                      {gw.senderId && <span>· Mask: {gw.senderId}</span>}
                      <span>· Limit {gw.dailyLimit}/day</span>
                    </div>
                  </div>
                </div>
                <StatusBadge status={gw.status} />
              </div>

              {gw.type === 'android_sim' && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2">
                  <span>SIM {gw.simSlot + 1}</span>
                  {gw.carrierName && <span>· {gw.carrierName}</span>}
                  {gw.deviceModel && <span>· {gw.deviceModel}</span>}
                  {gw.batteryLevel != null && (
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <Battery className="h-3.5 w-3.5" /> {gw.batteryLevel}%
                    </span>
                  )}
                  {!gw.lastSeenAt && <span className="text-amber-400">Not paired yet — click Pair Phone</span>}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {gw.type === 'android_sim' && (
                  <button
                    onClick={() => pairMut.mutate(gw)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
                  >
                    <QrCode className="h-3.5 w-3.5" /> Pair Phone (QR / Termux)
                  </button>
                )}
                <button
                  onClick={() => {
                    setTestTarget(gw);
                    setTestFeedback('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                >
                  <Send className="h-3.5 w-3.5" /> Test SMS
                </button>
                <button
                  onClick={() => {
                    if (confirm(`Delete gateway "${gw.name}"?`)) deleteMut.mutate(gw.id);
                  }}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>

              <div className="border-t border-slate-800 pt-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Key className="h-3 w-3" /> API Tokens
                </div>
                {(gw.tokens || []).filter((t) => t.isActive).map((t) => (
                  <div key={t.id} className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs">
                    <div>
                      <div className="font-medium text-slate-200">{t.name}</div>
                      <div className="font-mono text-slate-400">{t.tokenPrefix}</div>
                    </div>
                    <button
                      onClick={() => revokeTokenMut.mutate(t.id)}
                      className="text-rose-400 hover:text-rose-300 font-medium"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    value={tokenLabels[gw.id] || ''}
                    onChange={(e) => setTokenLabels((p) => ({ ...p, [gw.id]: e.target.value }))}
                    placeholder="New token label (e.g. POS, Website)"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <button
                    onClick={() => createTokenMut.mutate({ gwId: gw.id, gwName: gw.name, name: tokenLabels[gw.id] || 'API Token' })}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
                  >
                    + Generate Token
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {pairState && (
        <PairModal gateway={pairState.gateway} pairing={pairState.pairing} onClose={() => setPairState(null)} />
      )}

      {testTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">Send Test SMS via {testTarget.name}</h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Recipient Phone</label>
              <input
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+94751631755"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Message</label>
              <textarea
                rows={3}
                value={testBody}
                onChange={(e) => setTestBody(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>
            {testFeedback && <div className="text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-500/30 rounded-xl p-2.5">{testFeedback}</div>}
            <div className="flex justify-end gap-2">
              <button onClick={() => setTestTarget(null)} className="px-4 py-2 rounded-xl border border-slate-700 text-xs text-slate-300">Close</button>
              <button
                onClick={() => testSendMut.mutate({ id: testTarget.id, phone: testPhone, message: testBody })}
                disabled={testSendMut.isPending}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
              >
                {testSendMut.isPending ? 'Sending...' : 'Send SMS'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
