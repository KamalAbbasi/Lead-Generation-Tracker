'use client';
import { useState, useEffect } from 'react';
import { LogoMark } from '@/components/Logo';
import { IcSun, IcMoon } from '@/components/icons';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // adopt whatever the pre-paint script set, and allow toggling here too
  useEffect(() => {
    setTheme((document.documentElement.getAttribute('data-theme') as 'dark' | 'light') || 'dark');
  }, []);
  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('er-theme', next); } catch { /* ignore */ }
      return next;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (r.ok) {
        // full navigation so the proxy re-evaluates with the new session cookie
        const from = new URLSearchParams(window.location.search).get('from');
        window.location.replace(from && from.startsWith('/') ? from : '/');
        return;
      }
      const d = await r.json().catch(() => ({}));
      setErr(d.error || 'Invalid username or password');
      setLoading(false);
    } catch {
      setErr('Something went wrong — please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrap">
      <button className="icon-btn auth-theme" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle light or dark theme">
        {theme === 'dark' ? <IcSun /> : <IcMoon />}
      </button>

      <form className="auth-card" onSubmit={submit}>
        <LogoMark size={76} className="auth-mark" />
        <div className="auth-brand">East River</div>
        <div className="auth-title">Leads Outreach</div>
        <div className="auth-desc">Sign in to access the dashboard</div>

        <label className="auth-field">
          <span>Username</span>
          <input
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
          />
        </label>
        <label className="auth-field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
          />
        </label>

        {err && <div className="auth-err">{err}</div>}

        <button className="auth-btn" type="submit" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="auth-foot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/eastriver-logo.png" alt="East River" className="auth-foot-logo" />
          <div className="auth-foot-text">Leads Outreach · team access only</div>
        </div>
      </form>
    </div>
  );
}
