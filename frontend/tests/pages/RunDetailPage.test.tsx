import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RunDetailPage } from '../../src/pages/RunDetailPage';
import { runDetail } from '../components/fixtures';
import { renderWithProviders, stubFetch } from './helpers';

const render = () => renderWithProviders(<RunDetailPage />, { path: '/runs/r1', route: '/runs/:id' });
afterEach(() => vi.unstubAllGlobals());

describe('RunDetailPage', () => {
  it('renders the run: header, agents, recommendation, gate', async () => {
    stubFetch(() => Response.json(runDetail()));
    render();
    expect(await screen.findByTestId('run-status')).toHaveTextContent('Completed');
    expect(screen.getAllByTestId(/^agent-(DOCUMENT|IDENTITY|RISK)/)).toHaveLength(3);
    expect(screen.getByTestId('recommendation-decision')).toHaveTextContent('APPROVE');
    expect(screen.getByTestId('gate-outcome')).toHaveTextContent('Auto-executed');
  });
  it('shows the decision form while awaiting a human', async () => {
    stubFetch(() => Response.json(runDetail({ run: { ...runDetail().run, status: 'AWAITING_HUMAN', gateOutcome: 'AWAITING_HUMAN' }, gate: { outcome: 'AWAITING_HUMAN', reasons: ['x'] } })));
    render();
    expect(await screen.findByTestId('submit-decision')).toBeInTheDocument();
  });
  it('shows an error with retry', async () => {
    stubFetch(() => Response.json({ error: { code: 'NOT_FOUND', message: 'Run not found' } }, { status: 404 }));
    render();
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Run not found');
    expect(screen.getByTestId('retry')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('retry'));
  });
});
