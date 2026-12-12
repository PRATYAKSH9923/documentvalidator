import type { RunStatus } from '@dv/shared';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function isTerminal(status: RunStatus): boolean {
  switch (status) {
    case 'AWAITING_HUMAN':
    case 'COMPLETED':
    case 'FAILED':
      return true;
    case 'PENDING':
    case 'ANALYSIS':
    case 'RECOMMENDATION':
    case 'POLICY_GATE':
      return false;
    default:
      return assertNever(status);
  }
}

export function runStatusLabel(status: RunStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Pending';
    case 'ANALYSIS':
      return 'Analysing';
    case 'RECOMMENDATION':
      return 'Recommending';
    case 'POLICY_GATE':
      return 'Policy gate';
    case 'AWAITING_HUMAN':
      return 'Awaiting human';
    case 'COMPLETED':
      return 'Completed';
    case 'FAILED':
      return 'Failed';
    default:
      return assertNever(status);
  }
}

export function runStatusTone(status: RunStatus): Tone {
  switch (status) {
    case 'PENDING':
      return 'neutral';
    case 'ANALYSIS':
    case 'RECOMMENDATION':
    case 'POLICY_GATE':
      return 'info';
    case 'AWAITING_HUMAN':
      return 'warning';
    case 'COMPLETED':
      return 'success';
    case 'FAILED':
      return 'danger';
    default:
      return assertNever(status);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled run status: ${String(value)}`);
}
