import { Button } from './Button';

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" data-testid="error-state" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-2" onClick={onRetry} data-testid="retry">
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <p data-testid="empty-state" className="rounded-md border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
      {message}
    </p>
  );
}
