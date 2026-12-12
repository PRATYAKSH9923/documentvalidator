import { Link } from 'react-router-dom';
import type { RunSummaryDto } from '@dv/shared';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/ErrorState';
import { formatDateTime, titleCase } from '../../lib/format';
import { runStatusLabel, runStatusTone } from '../../lib/runStatus';

export function RunHistory({ runs }: { runs: RunSummaryDto[] }) {
  if (runs.length === 0) return <EmptyState message="No reviews have been run for this case." />;
  return (
    <ul className="divide-y text-sm" data-testid="run-history">
      {runs.map((r) => (
        <li key={r.id} className="flex items-center justify-between py-2" data-testid="run-history-item">
          <Link className="text-indigo-600 hover:underline" to={`/runs/${r.id}`}>
            {formatDateTime(r.startedAt)}
          </Link>
          <span className="text-gray-500">{titleCase(r.autonomyMode)}</span>
          <Badge tone={runStatusTone(r.status)}>{runStatusLabel(r.status)}</Badge>
        </li>
      ))}
    </ul>
  );
}
