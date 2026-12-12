import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Field, inputClass } from '../components/ui/Field';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? '/cases';
  if (user) return <Navigate to="/cases" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <Card title="Sign in" className="w-full max-w-sm" testId="login-card">
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3">
          <Field label="Username" name="username">
            <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" data-testid="username" />
          </Field>
          <Field label="Password" name="password">
            <input className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" data-testid="password" />
          </Field>
          {error && (
            <p role="alert" data-testid="login-error" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !username || !password} className="w-full" data-testid="login-submit">
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="text-xs text-gray-500">Demo credentials (synthetic): demo / demo-password</p>
        </form>
      </Card>
    </div>
  );
}
