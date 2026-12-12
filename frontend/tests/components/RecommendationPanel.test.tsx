import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecommendationPanel } from '../../src/components/run/RecommendationPanel';
import { recommendation } from './fixtures';

describe('RecommendationPanel', () => {
  it('shows decision, confidence and rationale; clicking a code calls the handler', async () => {
    const onSelect = vi.fn();
    render(<RecommendationPanel recommendation={recommendation} degraded={false} onSelectCode={onSelect} />);
    expect(screen.getByTestId('recommendation-decision')).toHaveTextContent('APPROVE');
    expect(screen.getByTestId('recommendation-confidence')).toHaveTextContent('92%');
    await userEvent.click(screen.getByTestId('cited-code'));
    expect(onSelect).toHaveBeenCalledWith('RISK_LOW');
    expect(screen.queryByTestId('fallback-badge')).toBeNull();
  });
  it('labels a degraded recommendation as a fallback', () => {
    render(<RecommendationPanel recommendation={recommendation} degraded onSelectCode={vi.fn()} />);
    expect(screen.getByTestId('fallback-badge')).toBeInTheDocument();
  });
});
