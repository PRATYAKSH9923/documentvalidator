import { render, screen } from '@testing-library/react';
import { WorkflowStrip } from '../../src/components/run/WorkflowStrip';
import { okAgent, runDetail } from './fixtures';

describe('WorkflowStrip', () => {
  it('draws three parallel analysis lanes with states from the agents', () => {
    const d = runDetail({ agents: [okAgent('DOCUMENT_COMPLETENESS'), okAgent('IDENTITY_CONSISTENCY', { state: 'FAILED', output: null }), okAgent('RISK_INDICATOR'), okAgent('RECOMMENDATION')] });
    render(<WorkflowStrip detail={d} />);
    expect(screen.getByTestId('analysis-lanes').children).toHaveLength(3);
    expect(screen.getByTestId('node-IDENTITY_CONSISTENCY')).toHaveAttribute('data-state', 'failed');
    expect(screen.getByTestId('node-RISK_INDICATOR')).toHaveAttribute('data-state', 'done');
  });
  it('shows Auto-executed or Human decision from the gate outcome', () => {
    const { rerender } = render(<WorkflowStrip detail={runDetail()} />);
    expect(screen.getByTestId('node-HANDOFF')).toHaveTextContent('Auto-executed');
    rerender(<WorkflowStrip detail={runDetail({ gate: { outcome: 'AWAITING_HUMAN', reasons: [] } })} />);
    expect(screen.getByTestId('node-HANDOFF')).toHaveTextContent('Human decision');
  });
});
