import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CasesPage } from '../../src/pages/CasesPage';
import { renderWithProviders, stubFetch } from './helpers';

const item = { id: 'c1', reference: 'CASE-1', scenario: null, customerName: 'Alex', customerType: 'INDIVIDUAL', onboardingStatus: 'PENDING', latestRun: null };
const render = () => renderWithProviders(<CasesPage />, { path: '/cases', route: '/cases' });
afterEach(() => vi.unstubAllGlobals());

describe('CasesPage', () => {
  it('shows loading, then data', async () => {
    stubFetch(() => Response.json({ cases: [item] }));
    render();
    expect(screen.getByTestId('spinner')).toBeInTheDocument();
    expect(await screen.findByTestId('case-row')).toHaveTextContent('CASE-1');
  });
  it('shows the empty state', async () => {
    stubFetch(() => Response.json({ cases: [] }));
    render();
    expect(await screen.findByTestId('empty-state')).toBeInTheDocument();
  });
  it('shows an error with a working retry', async () => {
    let fail = true;
    stubFetch(() => (fail ? Response.json({ error: { code: 'INTERNAL', message: 'Server down' } }, { status: 500 }) : Response.json({ cases: [item] })));
    render();
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Server down');
    fail = false;
    await userEvent.click(screen.getByTestId('retry'));
    expect(await screen.findByTestId('case-row')).toBeInTheDocument();
  });
});
