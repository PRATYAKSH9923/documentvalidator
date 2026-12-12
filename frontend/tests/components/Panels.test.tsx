import { render, screen } from '@testing-library/react';
import { ActionPanel } from '../../src/components/run/ActionPanel';
import { GatePanel } from '../../src/components/run/GatePanel';

describe('GatePanel and ActionPanel', () => {
  it('lists the gate reasons', () => {
    render(<GatePanel gate={{ outcome: 'AWAITING_HUMAN', reasons: ['low confidence', 'agent failed'] }} />);
    expect(screen.getByTestId('gate-outcome')).toHaveTextContent('Sent to a human');
    expect(screen.getByTestId('gate-reasons').children).toHaveLength(2);
  });
  it('shows the actor of the executed action', () => {
    render(<ActionPanel action={{ id: 1, runId: 'r', caseId: 'c', action: 'APPROVE_ONBOARDING', actor: 'system:auto-policy', executedAt: '2026-12-12T10:00:00Z' }} />);
    expect(screen.getByTestId('action-actor')).toHaveTextContent('system:auto-policy');
  });
  it('says nothing was executed when there is no action', () => {
    render(<ActionPanel action={null} />);
    expect(screen.getByTestId('no-action')).toBeInTheDocument();
  });
});
