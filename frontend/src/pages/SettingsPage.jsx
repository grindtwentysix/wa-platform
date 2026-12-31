import React, { useState } from 'react';
import { ShieldCheck, KeyRound } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const [setupData, setSetupData] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [twoFaMsg, setTwoFaMsg] = useState('');
  const [twoFaErr, setTwoFaErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const startSetup = async () => {
    setTwoFaErr('');
    setTwoFaMsg('');
    try {
      const res = await api.setup2fa();
      setSetupData(res);
    } catch (err) {
      setTwoFaErr(err.message);
    }
  };

  const confirmEnable = async (e) => {
    e.preventDefault();
    setTwoFaErr('');
    try {
      const res = await api.enable2fa(otpCode);
      setUser(res.user);
      setSetupData(null);
      setOtpCode('');
      setTwoFaMsg('Two-factor authentication is now enabled.');
    } catch (err) {
      setTwoFaErr(err.message);
    }
  };

  const handleDisable = async (e) => {
    e.preventDefault();
    setTwoFaErr('');
    try {
      const res = await api.disable2fa(disablePassword);
      setUser(res.user);
      setDisablePassword('');
      setTwoFaMsg('Two-factor authentication disabled.');
    } catch (err) {
      setTwoFaErr(err.message);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwErr('');
    setPwMsg('');
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated successfully.');
    } catch (err) {
      setPwErr(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Security &amp; 2FA</h1>
        <p className="text-sm text-slate-400">Protect your WhatsApp gateway dashboard with TOTP two-factor authentication</p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Authenticator App (TOTP 2FA)</h2>
          </div>
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full ${
              user?.totpEnabled
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {user?.totpEnabled ? 'Enabled' : 'Disabled'}
          </span>
        </div>

        {twoFaMsg && <p className="text-xs text-emerald-400">{twoFaMsg}</p>}
        {twoFaErr && <p className="text-xs text-rose-400">{twoFaErr}</p>}

        {user?.totpEnabled ? (
          <form onSubmit={handleDisable} className="space-y-3">
            <p className="text-xs text-slate-400">Enter your current password to disable 2FA.</p>
            <div className="flex gap-2">
              <input
                type="password"
                required
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="Current password"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white"
              >
                Disable 2FA
              </button>
            </div>
          </form>
        ) : setupData ? (
          <form onSubmit={confirmEnable} className="space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="bg-white p-2 rounded-xl">
                <img src={setupData.qrCodeDataUrl} alt="2FA QR Code" className="w-40 h-40" />
              </div>
              <div className="text-xs text-slate-300 space-y-2">
                <p>Scan this QR code with Google Authenticator, Authy, or 1Password.</p>
                <p className="font-mono text-emerald-300 break-all">Secret: {setupData.secret}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white"
              >
                Verify &amp; Enable
              </button>
            </div>
          </form>
        ) : (
          <button
            onClick={startSetup}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white"
          >
            Set Up 2FA
          </button>
        )}
      </div>

      <form
        onSubmit={handlePasswordChange}
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-sky-400" />
          <h2 className="text-base font-semibold text-white">Change Password</h2>
        </div>

        {pwMsg && <p className="text-xs text-emerald-400">{pwMsg}</p>}
        {pwErr && <p className="text-xs text-rose-400">{pwErr}</p>}

        <div className="space-y-3">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 characters)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 text-xs font-semibold text-white"
        >
          Update Password
        </button>
      </form>
    </div>
  );
}
