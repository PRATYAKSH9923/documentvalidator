import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StartReviewPanel } from '../../src/components/case/StartReviewPanel';

describe('StartReviewPanel', () => {
  it('renders five scenario cards and sends the selected mode and scenario', async () => {
    const onStart = vi.fn();
    render(<StartReviewPanel onStart={onStart} starting={false} />);
    expect(screen.getAllByTestId(/^scenario-/)).toHaveLength(5);
    await userEvent.click(screen.getByTestId('mode-EXCEPTION_ONLY'));
    await userEvent.click(screen.getByTestId('run-NORMAL'));
    expect(onStart).toHaveBeenLastCalledWith({ autonomyMode: 'EXCEPTION_ONLY' });
    await userEvent.selectOptions(screen.getByTestId('agent-picker-TIMEOUT'), 'RISK_INDICATOR');
    await userEvent.click(screen.getByTestId('run-TIMEOUT'));
    expect(onStart).toHaveBeenLastCalledWith({ autonomyMode: 'EXCEPTION_ONLY', simulateFailure: { agent: 'RISK_INDICATOR', mode: 'TIMEOUT', failAttempts: 1 } });
  });
  it('disables Run buttons while starting', () => {
    render(<StartReviewPanel onStart={vi.fn()} starting />);
    for (const b of screen.getAllByRole('button', { name: 'Run' })) expect(b).toBeDisabled();
  });
});
