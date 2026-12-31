import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  QrCode,
  KeyRound,
  Send,
  Trash2,
  PowerOff,
  Copy,
  Check,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { QrModal } from '../components/QrModal.jsx';

export function DevicesPage() {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [qrDevice, setQrDevice] = useState(null);
  const [testDevice, setTestDevice] = useState(null);
  const [revealedToken, setRevealedToken] = useState(null);
  const [copied, setCopied] = useState(false);

  // Add Device form state
  const [newName, setNewName] = useState('');
  const [newMinDelay, setNewMinDelay] = useState(1500);
  const [newMaxDelay, setNewMaxDelay] = useState(3500);
  const [newDailyLimit, setNewDailyLimit] = useState(1000);
  const [newWebhookUrl, setNewWebhookUrl] = useState('');

  // Test send state
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('Hello from WA Platform!');
  const [testNotice, setTestNotice] = useState('');

  // New token per device
  const [tokenNameByDevice, setTokenNameByDevice] = useState({});

  const { data, isLoading } = useQuery({
    queryKey: ['devices'],
    queryFn: api.listDevices,
    refetchInterval: 10000,
  });

  const createDeviceMutation = useMutation({
    mutationFn: api.createDevice,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      setShowAdd(false);
      setNewName('');
      setNewWebhookUrl('');
      if (res.initialToken) {
        setRevealedToken({ deviceName: res.device.name, token: res.initialToken });
      }
    },
  });

  const deleteDeviceMutation = useMutation({
    mutationFn: api.deleteDevice,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['devices'] }),
  });

  const logoutDeviceMutation = useMutation({
    mutationFn: api.logoutDevice,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['devices'] }),
  });

  const createTokenMutation = useMutation({
    mutationFn: ({ deviceId, name }) => api.createToken(deviceId, name),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      setRevealedToken({ deviceName: vars.deviceName, token: res.plainToken });
      setTokenNameByDevice((prev) => ({ ...prev, [vars.deviceId]: '' }));
    },
  });

  const revokeTokenMutation = useMutation({
    mutationFn: api.revokeToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['devices'] }),
  });

  const testSendMutation = useMutation({
    mutationFn: ({ id, phone, message }) => api.testSend(id, { phone, message }),
    onSuccess: (res) => {
      setTestNotice(`Queued message ${res.messageId}`);
      setTimeout(() => {
        setTestNotice('');
        setTestDevice(null);
      }, 1500);
    },
  });

  const copyToken = async (value) => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const devices = data?.devices || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">WhatsApp Devices</h1>
          <p className="text-sm text-slate-400">
            Scan QR codes to link WhatsApp numbers and manage per-device <code className="text-emerald-400">wap_</code> API tokens
          </p>
        </div>

        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Device
        </button>
      </div>

      {revealedToken && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-emerald-300 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              Save your new API token for {revealedToken.deviceName} (shown once)
            </div>
            <div className="font-mono text-sm text-white break-all">{revealedToken.token}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => copyToken(revealedToken.token)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-semibold text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Token'}
            </button>
            <button
              onClick={() => setRevealedToken(null)}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-sm text-slate-400 py-8">Loading devices...</div>
      ) : devices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-12 text-center space-y-3">
          <QrCode className="h-10 w-10 text-slate-500 mx-auto" />
          <div className="text-base font-medium text-white">No WhatsApp devices yet</div>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Add your first device, scan the QR code with WhatsApp, and use the generated <code className="text-emerald-400">wap_...</code> token from your POS or website.
          </p>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            Add First Device
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {devices.map((device) => (
            <div
              key={device.id}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{device.name}</h3>
                    <p className="text-xs font-mono text-slate-400 mt-0.5">
                      {device.phoneNumber ? `+${device.phoneNumber}` : 'Not linked yet'} &bull; Delay{' '}
                      {device.minDelayMs}-{device.maxDelayMs}ms &bull; Limit {device.dailyLimit}/day
                    </p>
                  </div>
                  <StatusBadge status={device.status} />
                </div>

                {device.lastError && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-300">
                    {device.lastError}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => setQrDevice(device)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {device.status === 'connected' ? 'View Status' : 'Scan QR / Link'}
                  </button>
                  <button
                    onClick={() => setTestDevice(device)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Test Send
                  </button>
                  {device.status === 'connected' && (
                    <button
                      onClick={() => logoutDeviceMutation.mutate(device.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300"
                    >
                      <PowerOff className="h-3.5 w-3.5" />
                      Unlink
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (window.confirm(`Delete device "${device.name}" and its tokens?`)) {
                        deleteDeviceMutation.mutate(device.id);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-300 ml-auto"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" />
                    API Tokens
                  </span>
                </div>

                <div className="space-y-2">
                  {(device.tokens || []).map((tok) => (
                    <div
                      key={tok.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-200 truncate">
                          {tok.name}{' '}
                          {!tok.isActive && (
                            <span className="ml-1 text-[10px] text-rose-400 uppercase">(Revoked)</span>
                          )}
                        </div>
                        <div className="font-mono text-slate-400">{tok.tokenPrefix}</div>
                      </div>
                      {tok.isActive && (
                        <button
                          onClick={() => revokeTokenMutation.mutate(tok.id)}
                          className="text-rose-400 hover:text-rose-300 text-xs font-medium shrink-0"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createTokenMutation.mutate({
                      deviceId: device.id,
                      deviceName: device.name,
                      name: tokenNameByDevice[device.id] || 'Integration Token',
                    });
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={tokenNameByDevice[device.id] || ''}
                    onChange={(e) =>
                      setTokenNameByDevice((prev) => ({ ...prev, [device.id]: e.target.value }))
                    }
                    placeholder="New token label (e.g. POS, Website)"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 shrink-0"
                  >
                    + Generate Token
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createDeviceMutation.mutate({
                name: newName,
                minDelayMs: Number(newMinDelay),
                maxDelayMs: Number(newMaxDelay),
                dailyLimit: Number(newDailyLimit),
                webhookUrl: newWebhookUrl || undefined,
              });
            }}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-white">Add WhatsApp Device</h3>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Device Label</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Main Sales Line"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Min Delay (ms)</label>
                <input
                  type="number"
                  min={250}
                  value={newMinDelay}
                  onChange={(e) => setNewMinDelay(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Max Delay (ms)</label>
                <input
                  type="number"
                  min={250}
                  value={newMaxDelay}
                  onChange={(e) => setNewMaxDelay(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Daily Message Cap (0 = unlimited)</label>
              <input
                type="number"
                min={0}
                value={newDailyLimit}
                onChange={(e) => setNewDailyLimit(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Webhook URL (optional)</label>
              <input
                type="url"
                value={newWebhookUrl}
                onChange={(e) => setNewWebhookUrl(e.target.value)}
                placeholder="https://your-app.com/webhooks/whatsapp"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createDeviceMutation.isPending}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Create Device
              </button>
            </div>
          </form>
        </div>
      )}

      {testDevice && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              testSendMutation.mutate({
                id: testDevice.id,
                phone: testPhone,
                message: testMessage,
              });
            }}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-white">Send Test Message ({testDevice.name})</h3>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Recipient Phone (International format)</label>
              <input
                required
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="94771234567"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Message</label>
              <textarea
                required
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            {testSendMutation.error && (
              <p className="text-xs text-rose-400">{testSendMutation.error.message}</p>
            )}
            {testNotice && <p className="text-xs text-emerald-400">{testNotice}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTestDevice(null)}
                className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={testSendMutation.isPending}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Queue Test Message
              </button>
            </div>
          </form>
        </div>
      )}

      <QrModal
        device={qrDevice}
        onClose={() => setQrDevice(null)}
        onConnected={() => queryClient.invalidateQueries({ queryKey: ['devices'] })}
      />
    </div>
  );
}
