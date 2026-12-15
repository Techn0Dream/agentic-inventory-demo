import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IS_MOCK } from '../api.js';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_CREDS = [
  { label: 'Admin', email: 'admin@demo.com', pass: 'Admin@123' },
  { label: 'Inventory Manager', email: 'manager@demo.com', pass: 'Manager@123' },
  { label: 'Analyst', email: 'analyst@demo.com', pass: 'Analyst@123' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function quickLogin(cred) {
    setEmail(cred.email);
    setPassword(cred.pass);
    setError(null);
    setBusy(true);
    try {
      await login(cred.email, cred.pass);
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div style={{ marginBottom: 18 }}>
          <Link to="/" className="login-back-link">← Public site</Link>
          <h1 className="page-title">Inventory Admin</h1>
          <p className="page-subtitle">
            Sign in to manage catalog, stock, sales, and analytics
            {IS_MOCK ? ' in the demo workspace.' : '.'}
          </p>
        </div>

        <ErrorBanner error={error} onDismiss={() => setError(null)} />

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@demo.com"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 4 }}
            disabled={busy}
          >
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="demo-accounts">
          <div className="field-label">Demo Accounts</div>
          <div className="demo-btn-list">
            {DEMO_CREDS.map((cred) => (
              <button
                key={cred.email}
                type="button"
                className="btn btn-sm"
                style={{ justifyContent: 'space-between' }}
                onClick={() => quickLogin(cred)}
                disabled={busy}
              >
                <span>{cred.label}</span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                  {cred.email}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
