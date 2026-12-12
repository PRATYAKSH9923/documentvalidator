export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" data-testid="spinner" className="flex items-center gap-2 py-6 text-sm text-gray-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-indigo-600" />
      {label}…
    </div>
  );
}
