import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UploadDialog } from '../../src/components/upload/UploadDialog';

const CHUNK = 1024 * 1024;

function stub(opts: { completeStatus?: number; failChunks?: boolean } = {}) {
  let failing = opts.failChunks ?? false;
  vi.stubGlobal('crypto', { subtle: { digest: async () => new Uint8Array(32).buffer } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/config')) return Response.json({ chunkSize: CHUNK, maxBytes: 1e8 });
      if (url.endsWith('/api/uploads')) return Response.json({ uploadId: 'u1', chunkSize: CHUNK }, { status: 201 });
      if (/chunks\//.test(url)) return failing ? Response.json({ error: { code: 'X', message: 'boom' } }, { status: 500 }) : Response.json({});
      if (url.endsWith('/u1')) return Response.json({ status: 'IN_PROGRESS', receivedChunks: [], totalChunks: 1 });
      if (url.endsWith('/complete')) {
        if (opts.completeStatus === 422) return Response.json({ error: { code: 'INVALID_CASE', message: 'Bad file', details: [{ path: ['customerProfile', 'fullName'], message: 'Required' }] } }, { status: 422 });
        return Response.json({ purpose: 'CASE_JSON', caseIds: [], references: [] }, { status: 201 });
      }
      throw new Error(`unexpected ${init.method} ${url}`);
    }),
  );
  return { heal: () => (failing = false) };
}

const renderDialog = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UploadDialog purpose="CASE_JSON" onClose={vi.fn()} />
    </QueryClientProvider>,
  );
const pick = async () => {
  await userEvent.upload(screen.getByTestId('upload-input'), new File(['{}'], 'cases.json', { type: 'application/json' }));
  await userEvent.click(screen.getByTestId('upload-start'));
};
afterEach(() => vi.unstubAllGlobals());

describe('UploadDialog', () => {
  it('reaches done with 100% progress', async () => {
    stub();
    renderDialog();
    await pick();
    await waitFor(() => expect(screen.getByTestId('upload-state')).toHaveTextContent('done'));
    expect(screen.getByTestId('upload-progress')).toHaveAttribute('data-value', '100');
  });
  it('lists validation issues from a 422', async () => {
    stub({ completeStatus: 422 });
    renderDialog();
    await pick();
    expect(await screen.findByTestId('upload-issues')).toHaveTextContent('customerProfile.fullName: Required');
  });
  it('offers Retry after a failure and completes on retry', async () => {
    const s = stub({ failChunks: true });
    renderDialog();
    await pick();
    expect(await screen.findByTestId('upload-retry')).toBeInTheDocument();
    s.heal();
    await userEvent.click(screen.getByTestId('upload-retry'));
    await waitFor(() => expect(screen.getByTestId('upload-state')).toHaveTextContent('done'));
  });
});
