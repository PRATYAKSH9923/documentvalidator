import type { Finding } from '@dv/shared';
import { SeverityBadge } from '../ui/SeverityBadge';

export function FindingList({ findings, highlightCode }: { findings: Finding[]; highlightCode?: string | null }) {
  if (findings.length === 0) return <p className="text-sm text-gray-500">No findings.</p>;
  return (
    <ul className="space-y-2" data-testid="finding-list">
      {findings.map((f, i) => (
        <li
          key={`${f.code}-${i}`}
          data-finding-code={f.code}
          data-testid="finding"
          className={`rounded border p-2 text-sm ${highlightCode === f.code ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-300' : 'border-gray-200'}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={f.severity} />
            <code className="text-xs text-gray-600">{f.code}</code>
          </div>
          <p className="mt-1">{f.message}</p>
          {f.evidence.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-xs text-gray-600">
              {f.evidence.map((ev, j) => (
                <li key={j}>{ev}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
