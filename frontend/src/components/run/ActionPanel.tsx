import type { ActionDto } from '@dv/shared';
import { formatDateTime } from '../../lib/format';
import { Card } from '../ui/Card';

/** What the system actually did. Kept apart from the recommendation so "AI advised" and "system did" are not confused. */
export function ActionPanel({ action }: { action: ActionDto | null }) {
  return (
    <Card title="Action executed" testId="action-panel">
      {!action ? (
        <p className="text-sm text-gray-500" data-testid="no-action">
          No action has been executed yet.
        </p>
      ) : (
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1 text-sm">
          <dt className="text-gray-500">Action</dt>
          <dd data-testid="action-name">{action.action}</dd>
          <dt className="text-gray-500">By</dt>
          <dd data-testid="action-actor">{action.actor}</dd>
          <dt className="text-gray-500">At</dt>
          <dd>{formatDateTime(action.executedAt)}</dd>
        </dl>
      )}
    </Card>
  );
}
