import type { RunDetailResponse } from '@dv/shared';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

export function GatePanel({ gate }: { gate: RunDetailResponse['gate'] }) {
  return (
    <Card title="Policy gate" testId="gate-panel">
      {!gate ? (
        <p className="text-sm text-gray-500">The run has not reached the policy gate.</p>
      ) : (
        <>
          <Badge tone={gate.outcome === 'AUTO_EXECUTED' ? 'success' : 'warning'} testId="gate-outcome">
            {gate.outcome === 'AUTO_EXECUTED' ? 'Auto-executed' : 'Sent to a human'}
          </Badge>
          <ul className="mt-2 list-disc pl-5 text-sm" data-testid="gate-reasons">
            {gate.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
