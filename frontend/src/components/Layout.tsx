import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Button } from './ui/Button';

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/cases" className="text-lg font-semibold">
            Onboarding Case Reviewer
          </Link>
          <span data-testid="synthetic-note" className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            Synthetic data only
          </span>
          <div className="flex items-center gap-3 text-sm">
            <span data-testid="current-user">{user?.username}</span>
            <Button variant="secondary" onClick={() => void logout()} data-testid="logout">
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
