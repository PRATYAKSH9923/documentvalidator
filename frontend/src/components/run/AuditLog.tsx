import { useState } from 'react';
import { useRunAudit } from '../../api/queries';
import { formatDateTime } from '../../lib/format';
import { Card } from '../ui/Card';
import { QueryBoundary } from '../ui/QueryBoundary';

export function AuditLog({ runId }: { runId: string }) {
  const [open, setOpen] = useState(false);
  const query = useRunAudit(runId, open);
  return (
    <Card title="Audit log" testId="audit-log">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-sm text-indigo-600" data-testid="audit-toggle">
          {open ? 'Hide events' : 'Show events'}
        </summary>
        {open && (
          <QueryBoundary query={query}>
            {(data) => (
              <ol className="mt-2 space-y-1 text-xs" data-testid="audit-events">
                {data.events.map((ev) => (
                  <li key={ev.id} data-testid="audit-event" className="flex gap-2">
                    <time className="shrink-0 text-gray-500">{formatDateTime(ev.createdAt)}</time>
                    <strong>{ev.type}</strong>
                    <span className="text-gray-600">{ev.actor}</span>
                  </li>
                ))}
              </ol>
            )}
          </QueryBoundary>
        )}
      </details>
    </Card>
  );
}
