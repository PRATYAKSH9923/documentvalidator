import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestContext } from './helpers.js';

const CHUNK = 100;

function setup() {
  const uploadDir = mkdtempSync(join(tmpdir(), 'docval-upload-'));
  const ctx = createTestContext({ MAX_CHUNK_BYTES: String(CHUNK), UPLOAD_DIR: uploadDir });
  const app = createApp({ config: ctx.config, repos: ctx.repos, supervisor: ctx.supervisor });
  return { ...ctx, app, uploadDir };
}

async function login(app: ReturnType<typeof createApp>): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ username: 'demo', password: 'demo-password' });
  return 'Bearer ' + String(res.body.token);
}

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

function split(data: Buffer): Buffer[] {
  const parts: Buffer[] = [];
  for (let i = 0; i < data.length; i += CHUNK) parts.push(data.subarray(i, i + CHUNK));
  return parts;
}

async function initUpload(
  app: ReturnType<typeof createApp>,
  auth: string,
  data: Buffer,
  extra: Record<string, unknown> = {},
  declaredSha = sha256(data),
) {
  return request(app)
    .post('/api/uploads')
    .set('Authorization', auth)
    .send({ fileName: 'cases.json', totalSize: data.length, totalChunks: split(data).length, sha256: declaredSha, purpose: 'CASE_JSON', ...extra });
}

const sendChunk = (app: ReturnType<typeof createApp>, auth: string, id: string, index: number, data: Buffer) =>
  request(app)
    .put('/api/uploads/' + id + '/chunks/' + index)
    .set('Authorization', auth)
    .set('Content-Type', 'application/octet-stream')
    .send(data);

function newCaseJson(reference: string): Buffer {
  return Buffer.from(
    JSON.stringify([
      {
        reference,
        customerProfile: { fullName: 'Test Uploaded', dateOfBirth: '1990-01-01', nationality: 'GB', customerType: 'INDIVIDUAL' },
        identity: { documentType: 'PASSPORT', documentNumber: 'SYN9', nameOnDocument: 'Test Uploaded', dobOnDocument: '1990-01-01', expiryDate: '2033-01-01', issuingCountry: 'GB' },
        address: { line1: '1 Upload Road', city: 'Chunkton', postcode: 'CH1 1UP', country: 'GB', residencySinceYear: 2020 },
        employment: { status: 'EMPLOYED', employerName: 'Test Ltd', occupation: 'Tester', annualIncome: 40000, sourceOfFunds: 'Salary' },
        documents: [],
        riskIndicators: { pepFlag: false, sanctionsHit: false, adverseMedia: false, highRiskCountry: false, expectedMonthlyVolume: 1000, cashIntensive: false },
      },
    ]),
  );
}

describe('chunked upload', () => {
  it('assembles chunks sent out of order, verifies the checksum, and creates the case', async () => {
    const { app, repos } = setup();
    const auth = await login(app);
    const data = newCaseJson('CASE-UPLOADED-1');
    const parts = split(data);
    expect(parts.length).toBeGreaterThan(3);

    const init = await initUpload(app, auth, data);
    expect(init.status).toBe(201);
    expect(init.body.chunkSize).toBe(CHUNK);

    for (const index of [...parts.keys()].reverse()) {
      expect((await sendChunk(app, auth, init.body.uploadId, index, parts[index] ?? Buffer.alloc(0))).status).toBe(200);
    }
    // Re-sending a chunk is idempotent.
    expect((await sendChunk(app, auth, init.body.uploadId, 0, parts[0] ?? Buffer.alloc(0))).status).toBe(200);

    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(201);
    expect(done.body.references).toEqual(['CASE-UPLOADED-1']);
    expect(repos.caseReferenceExists('CASE-UPLOADED-1')).toBe(true);
  });

  it('rejects completion while a chunk is missing, and lists which', async () => {
    const { app } = setup();
    const auth = await login(app);
    const data = newCaseJson('CASE-UPLOADED-2');
    const parts = split(data);
    const init = await initUpload(app, auth, data);
    for (const index of [...parts.keys()].slice(1)) await sendChunk(app, auth, init.body.uploadId, index, parts[index] ?? Buffer.alloc(0));

    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(409);
    expect(done.body.error.details.missing).toEqual([0]);

    // Resume: send only the missing chunk, then complete.
    await sendChunk(app, auth, init.body.uploadId, 0, parts[0] ?? Buffer.alloc(0));
    expect((await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth)).status).toBe(201);
  });

  it('rejects a wrong checksum and inserts nothing', async () => {
    const { app, repos } = setup();
    const auth = await login(app);
    const data = newCaseJson('CASE-UPLOADED-3');
    const parts = split(data);
    const init = await initUpload(app, auth, data, {}, sha256(Buffer.from('something else')));
    for (const [index, part] of parts.entries()) await sendChunk(app, auth, init.body.uploadId, index, part);

    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(422);
    expect(done.body.error.code).toBe('CHECKSUM_MISMATCH');
    expect(repos.caseReferenceExists('CASE-UPLOADED-3')).toBe(false);
  });

  it('returns 422 with schema issues for invalid case content and inserts nothing', async () => {
    const { app, repos } = setup();
    const auth = await login(app);
    const data = Buffer.from(JSON.stringify([{ reference: 'CASE-BAD', customerProfile: {} }]));
    const parts = split(data);
    const init = await initUpload(app, auth, data);
    for (const [index, part] of parts.entries()) await sendChunk(app, auth, init.body.uploadId, index, part);

    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(422);
    expect(done.body.error.code).toBe('INVALID_CASE');
    expect(Array.isArray(done.body.error.details)).toBe(true);
    expect(repos.caseReferenceExists('CASE-BAD')).toBe(false);
  });

  it('rejects a duplicate case reference', async () => {
    const { app } = setup();
    const auth = await login(app);
    const data = newCaseJson('CASE-1001');
    const init = await initUpload(app, auth, data);
    for (const [index, part] of split(data).entries()) await sendChunk(app, auth, init.body.uploadId, index, part);
    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(422);
    expect(done.body.error.code).toBe('DUPLICATE_REFERENCE');
  });

  it('enforces size, type and chunk-shape limits', async () => {
    const { app } = setup();
    const auth = await login(app);
    const data = newCaseJson('CASE-UPLOADED-4');

    expect((await initUpload(app, auth, data, { fileName: 'cases.exe' })).status).toBe(400);
    expect((await initUpload(app, auth, data, { totalChunks: 99 })).status).toBe(400);

    const init = await initUpload(app, auth, data);
    expect((await sendChunk(app, auth, init.body.uploadId, 0, Buffer.alloc(CHUNK - 1))).status).toBe(400);
    expect((await sendChunk(app, auth, init.body.uploadId, 99, Buffer.alloc(CHUNK))).status).toBe(400);
    expect((await sendChunk(app, auth, init.body.uploadId, 0, Buffer.alloc(CHUNK + 1))).status).toBe(413);
  });

  it('attaches a supporting document under a server-generated file name', async () => {
    const { app, repos, uploadDir, caseByRef } = setup();
    const auth = await login(app);
    const target = caseByRef('CASE-1001');
    const data = Buffer.from('synthetic proof of address '.repeat(10));
    const init = await initUpload(app, auth, data, { fileName: '../../evil.txt', purpose: 'SUPPORTING_DOCUMENT', caseId: target.id });
    expect(init.status).toBe(201);
    for (const [index, part] of split(data).entries()) await sendChunk(app, auth, init.body.uploadId, index, part);

    const done = await request(app).post('/api/uploads/' + init.body.uploadId + '/complete').set('Authorization', auth);
    expect(done.status).toBe(201);

    const files = repos.listCaseFiles(target.id);
    expect(files).toHaveLength(1);
    expect(files[0]?.fileName).toBe('evil.txt');
    expect(readdirSync(join(uploadDir, 'files'))).toEqual([done.body.fileId + '.bin']);
  });

  it('requires authentication', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/uploads').send({})).status).toBe(401);
  });
});
