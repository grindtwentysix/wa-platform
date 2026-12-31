import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquareText, ShieldCheck, Loader2 } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export function LoginPage() {
  const navigate = useNavigate();
  const { completeLogin } = useAuth();

  const [email, setEmail] = useState('admin@waplatform.local');
  const [password, setPassword] = useState('');
  const [tempToken, setTempToken] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login({ email, password });
      if (res.requiresTwoFactor) {
        setTempToken(res.tempToken);
      } else {
        completeLogin(res.token, res.user);
        navigate('/');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2fa = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.verify2fa({ tempToken, code: otpCode });
      completeLogin(res.token, res.user);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            {tempToken ? <ShieldCheck className="h-6 w-6" /> : <MessageSquareText className="h-6 w-6" />}
          </div>
          <h1 className="text-xl font-bold text-white">
            {tempToken ? 'Two-Factor Verification' : 'Sign in to WA Platform'}
          </h1>
          <p className="text-sm text-slate-400">
            {tempToken
              ? 'Enter the 6-digit code from your authenticator app.'
              : 'Self-hosted multi-device WhatsApp gateway dashboard'}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        {!tempToken ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="admin@waplatform.local"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign In
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify2fa} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Authenticator Code</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center text-lg tracking-[0.4em] font-mono text-white focus:border-emerald-500 focus:outline-none"
                placeholder="000000"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify Code
            </button>

            <button
              type="button"
              onClick={() => {
                setTempToken(null);
                setOtpCode('');
                setError('');
              }}
              className="w-full text-xs text-slate-400 hover:text-slate-200"
            >
              Back to email login
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
