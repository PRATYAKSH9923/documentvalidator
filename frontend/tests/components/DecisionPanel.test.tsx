import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DecisionPanel } from '../../src/components/run/DecisionPanel';
import { recommendation } from './fixtures';

const base = { recommendation, humanDecision: null, onSubmit: vi.fn(), submitting: false };

describe('DecisionPanel', () => {
  it('renders only while AWAITING_HUMAN', () => {
    const { container, rerender } = render(<DecisionPanel {...base} status="COMPLETED" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DecisionPanel {...base} status="AWAITING_HUMAN" />);
    expect(screen.getByTestId('decision-panel')).toBeInTheDocument();
  });
  it('requires a comment', async () => {
    const onSubmit = vi.fn();
    render(<DecisionPanel {...base} onSubmit={onSubmit} status="AWAITING_HUMAN" />);
    await userEvent.click(screen.getByTestId('submit-decision'));
    expect(screen.getByTestId('comment-error')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('shows the override notice and submits decision with comment', async () => {
    const onSubmit = vi.fn();
    render(<DecisionPanel {...base} onSubmit={onSubmit} status="AWAITING_HUMAN" />);
    expect(screen.queryByTestId('override-notice')).toBeNull();
    await userEvent.click(screen.getByTestId('decision-REJECT'));
    expect(screen.getByTestId('override-notice')).toBeInTheDocument();
    await userEvent.type(screen.getByTestId('decision-comment'), 'Too risky');
    await userEvent.click(screen.getByTestId('submit-decision'));
    expect(onSubmit).toHaveBeenCalledWith('REJECT', 'Too risky');
  });
  it('is a read-only record once a decision exists', () => {
    render(<DecisionPanel {...base} status="COMPLETED" humanDecision={{ runId: 'r1', reviewer: 'demo', decision: 'REJECT', comment: 'no', overrodeAi: true, decidedAt: '2026-12-12T10:00:00Z' }} />);
    expect(screen.getByTestId('decision-reviewer')).toHaveTextContent('demo');
    expect(screen.getByTestId('override-record')).toBeInTheDocument();
    expect(screen.queryByTestId('submit-decision')).toBeNull();
  });
});
