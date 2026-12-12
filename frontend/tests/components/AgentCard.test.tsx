import { render, screen } from '@testing-library/react';
import { AgentCard } from '../../src/components/run/AgentCard';
import { okAgent } from './fixtures';

const attempt = (n: number, status: 'OK' | 'ERROR') => ({ id: n, runId: 'r', stage: 'ANALYSIS', agent: 'RISK_INDICATOR' as const, attempt: n, status, input: {}, output: null, error: status === 'ERROR' ? 'boom' : null, startedAt: '2026-12-12T10:00:00Z', durationMs: 5 });

describe('AgentCard', () => {
  it('renders findings with severity labels and confidence', () => {
    render(<AgentCard summary={okAgent('RISK_INDICATOR')} attempts={[attempt(1, 'OK')]} />);
    expect(screen.getByTestId('severity-badge')).toHaveTextContent('LOW');
    expect(screen.getByTestId('agent-confidence')).toHaveTextContent('90%');
    expect(screen.queryByTestId('attempts')).toBeNull();
  });
  it('shows the Attempts disclosure when there is more than one attempt', () => {
    render(<AgentCard summary={okAgent('RISK_INDICATOR', { attempts: 2 })} attempts={[attempt(1, 'ERROR'), attempt(2, 'OK')]} />);
    expect(screen.getByTestId('attempts')).toHaveTextContent('Attempts (2)');
    expect(screen.getAllByTestId('attempt')).toHaveLength(2);
  });
  it('shows the error and no confidence for a FAILED agent', () => {
    render(<AgentCard summary={okAgent('RISK_INDICATOR', { state: 'FAILED', output: null, error: 'gave up' })} attempts={[]} />);
    expect(screen.getByTestId('agent-error')).toHaveTextContent('gave up');
    expect(screen.queryByTestId('agent-confidence')).toBeNull();
    expect(screen.getByTestId('agent-status')).toHaveTextContent('FAILED');
  });
});
