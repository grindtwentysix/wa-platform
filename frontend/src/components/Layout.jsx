import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Smartphone,
  ScrollText,
  Code2,
  Settings,
  LogOut,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/devices', label: 'Devices & QR', icon: Smartphone },
  { to: '/logs', label: 'Message Logs', icon: ScrollText },
  { to: '/api-docs', label: 'API Reference', icon: Code2 },
  { to: '/settings', label: 'Security & 2FA', icon: Settings },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      <aside className="w-64 shrink-0 border-r border-slate-800 bg-slate-900/60 hidden md:flex flex-col">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <MessageSquareText className="h-5 w-5" />
          </div>
          <div>
            <div className="font-semibold tracking-tight text-white">WA Platform</div>
            <div className="text-[11px] text-slate-400">Self-Hosted Gateway</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="px-3 pb-3">
          <a
            href="/sms/"
            className="flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold bg-sky-500/10 text-sky-300 border border-sky-500/25 hover:bg-sky-500/20 transition-colors"
          >
            <span>SMS Gateway</span>
            <span>↗</span>
          </a>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-medium text-slate-200 truncate">{user?.name || 'Admin'}</div>
            <div className="text-slate-400 truncate">{user?.email}</div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden border-b border-slate-800 bg-slate-900/80 px-4 py-3 flex items-center justify-between gap-2 overflow-x-auto">
          <span className="font-semibold text-emerald-400 shrink-0">WA Platform</span>
          <div className="flex items-center gap-2 text-xs">
            {NAV_ITEMS.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `px-2.5 py-1.5 rounded-md shrink-0 ${
                    isActive ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
            <a href="/sms/" className="px-2.5 py-1.5 rounded-md bg-sky-500/15 text-sky-300 shrink-0">
              SMS ↗
            </a>
            <button onClick={handleLogout} className="px-2 py-1.5 text-rose-400 shrink-0">
              Logout
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 md:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
