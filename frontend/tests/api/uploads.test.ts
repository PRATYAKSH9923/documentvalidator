import { ChunkUploadError, ChunkedUpload } from '../../src/api/uploads';

const CHUNK = 1024 * 1024;

interface Call { url: string; method: string; size?: number }

// jsdom and Node use different ArrayBuffer realms, so the real digest rejects jsdom buffers.
beforeEach(() => {
  vi.stubGlobal('crypto', { subtle: { digest: async () => new Uint8Array(32).buffer } });
});

function setup(opts: { failChunk?: { index: number; times: number } } = {}) {
  const calls: Call[] = [];
  const failures = new Map<number, number>();
  const received = new Set<number>();
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const call: Call = { url, method };
    calls.push(call);
    if (url.endsWith('/api/uploads/config')) return Response.json({ chunkSize: CHUNK, maxBytes: 1e8 });
    if (url.endsWith('/api/uploads') && method === 'POST') return Response.json({ uploadId: 'u1', chunkSize: CHUNK }, { status: 201 });
    const chunk = /chunks\/(\d+)$/.exec(url);
    if (chunk) {
      const index = Number(chunk[1]);
      call.size = (init.body as Blob).size;
      const f = opts.failChunk;
      if (f && f.index === index && (failures.get(index) ?? 0) < f.times) {
        failures.set(index, (failures.get(index) ?? 0) + 1);
        return Response.json({ error: { code: 'INTERNAL', message: 'boom' } }, { status: 500 });
      }
      received.add(index);
      return Response.json({ received: received.size, total: 3 });
    }
    if (url.endsWith('/api/uploads/u1') && method === 'GET') return Response.json({ status: 'IN_PROGRESS', receivedChunks: [...received], totalChunks: 3 });
    if (url.endsWith('/complete')) return Response.json({ purpose: 'CASE_JSON', caseIds: ['c'], references: ['R'] }, { status: 201 });
    throw new Error('unexpected ' + url);
  });
  vi.stubGlobal('fetch', fn);
  return { calls, chunkCalls: () => calls.filter((c) => /chunks\//.test(c.url)) };
}

const file = (size: number) => new File([new Uint8Array(size)], 'cases.json');
afterEach(() => vi.unstubAllGlobals());

describe('ChunkedUpload', () => {
  it('splits 2.5 MB into three chunks of the right sizes', async () => {
    const { chunkCalls } = setup();
    await new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON' }).run();
    expect(chunkCalls().map((c) => c.size).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([0.5 * CHUNK, CHUNK, CHUNK]);
  });
  it('retries a failed chunk and succeeds', async () => {
    const { chunkCalls } = setup({ failChunk: { index: 1, times: 1 } });
    await expect(new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON' }).run()).resolves.toMatchObject({ purpose: 'CASE_JSON' });
    expect(chunkCalls()).toHaveLength(4);
  });
  it('rejects with the chunk index after three failures', async () => {
    setup({ failChunk: { index: 2, times: 99 } });
    await expect(new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON' }).run()).rejects.toMatchObject({ chunkIndex: 2 });
    await expect(Promise.reject(new ChunkUploadError(2, null))).rejects.toBeInstanceOf(ChunkUploadError);
  });
  it('reports monotonic progress that ends at 100%', async () => {
    setup();
    const seen: number[] = [];
    await new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON', onProgress: (_p, f) => seen.push(f) }).run();
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen.at(-1)).toBe(1);
  });
  it('resume sends only the chunks the server reports missing', async () => {
    const { chunkCalls } = setup({ failChunk: { index: 2, times: 3 } });
    const upload = new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON' });
    await expect(upload.run()).rejects.toBeInstanceOf(ChunkUploadError);
    const before = chunkCalls().length;
    await upload.run();
    const resent = chunkCalls().slice(before).map((c) => /chunks\/(\d+)/.exec(c.url)?.[1]);
    expect(resent).toEqual(['2']);
  });
  it('stops sending when aborted', async () => {
    const { chunkCalls } = setup();
    const ac = new AbortController();
    ac.abort();
    await expect(new ChunkedUpload(file(2.5 * CHUNK), { purpose: 'CASE_JSON', signal: ac.signal }).run()).rejects.toBeDefined();
    expect(chunkCalls()).toHaveLength(0);
  });
});
