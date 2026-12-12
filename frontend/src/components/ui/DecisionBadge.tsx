import type { Decision } from '@dv/shared';

const STYLES: Record<Decision, string> = {
  APPROVE: 'bg-dec-approve/10 text-dec-approve ring-dec-approve/30',
  REFER: 'bg-dec-refer/10 text-dec-refer ring-dec-refer/30',
  REJECT: 'bg-dec-reject/10 text-dec-reject ring-dec-reject/30',
};

export function DecisionBadge({ decision, testId = 'decision-badge' }: { decision: Decision; testId?: string }) {
  return (
    <span data-testid={testId} className={`inline-flex rounded-md px-2 py-0.5 text-sm font-semibold ring-1 ring-inset ${STYLES[decision]}`}>
      {decision}
    </span>
  );
}
