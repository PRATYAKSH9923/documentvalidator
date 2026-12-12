import type { ReactNode } from 'react';

export function Field({ label, name, error, children, hint }: { label: string; name: string; error?: string | undefined; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-gray-700">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
      {error && (
        <span role="alert" data-testid={`error-${name}`} className="mt-1 block text-xs text-red-600">
          {error}
        </span>
      )}
    </label>
  );
}

export const inputClass = 'block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';
