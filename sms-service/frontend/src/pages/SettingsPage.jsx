import React, { useState } from 'react';
import { ShieldCheck, KeyRound } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const [setupData, setSetupData] = useState(null);
  const [otp, setOtp] = useState('');
  const [disablePw, setDisablePw] = useState('');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState('');

  const start2fa = async () => {
    setMsg('');
    const res = await api.setup2fa();
    setSetupData(res);
  };

  const enable2fa = async (e) => {
    e.preventDefault();
    try {
      const res = await api.enable2fa(otp);
      setUser(res.user);
      setSetupData(null);
      setOtp('');
      setMsg('Two-factor authentication enabled.');
    } catch (err) {
      setMsg(err.message);
    }
  };

  const disable2fa = async (e) => {
    e.preventDefault();
    try {
      const res = await api.disable2fa(disablePw);
      setUser(res.user);
      setDisablePw('');
      setMsg('Two-factor authentication disabled.');
    } catch (err) {
      setMsg(err.message);
    }
  };

  const changePw = async (e) => {
    e.preventDefault();
    try {
      await api.changePassword(pwForm);
      setPwForm({ currentPassword: '', newPassword: '' });
      setMsg('Password updated successfully.');
    } catch (err) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Security &amp; 2FA</h1>
        <p className="text-sm text-slate-400">Protect your SMS gateway admin account with TOTP 2FA</p>
      </div>

      {msg && <div className="px-4 py-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-200 text-xs">{msg}</div>}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Authenticator App (TOTP 2FA)</h2>
              <p className="text-xs text-slate-400">Status: {user?.totpEnabled ? 'Enabled' : 'Disabled'}</p>
            </div>
          </div>
          {!user?.totpEnabled && !setupData && (
            <button onClick={start2fa} className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white">
              Set Up 2FA
            </button>
          )}
        </div>

        {setupData && (
          <form onSubmit={enable2fa} className="space-y-3 border-t border-slate-800 pt-4">
            <div className="bg-white p-2 rounded-xl w-fit"><img src={setupData.qrDataUrl} alt="2FA QR" className="w-44 h-44" /></div>
            <div className="text-xs text-slate-400">Secret: <code className="text-amber-300">{setupData.secret}</code></div>
            <div className="flex gap-2">
              <input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit code" required className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white">Confirm &amp; Enable</button>
            </div>
          </form>
        )}

        {user?.totpEnabled && (
          <form onSubmit={disable2fa} className="flex gap-2 border-t border-slate-800 pt-4">
            <input type="password" value={disablePw} onChange={(e) => setDisablePw(e.target.value)} placeholder="Current password to disable 2FA" required className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white">Disable 2FA</button>
          </form>
        )}
      </div>

      <form onSubmit={changePw} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-sky-400" /><h2 className="text-base font-semibold text-white">Change Password</h2></div>
        <input type="password" required placeholder="Current Password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" />
        <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white" />
        <button type="submit" className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white">Update Password</button>
      </form>
    </div>
  );
}
