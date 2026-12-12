import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { createTestContext } from './helpers.js';

function setup() {
  const ctx = createTestContext();
  ctx.repos.insertUser('analyst-only', hashPassword('pw'), ['ANALYST']);
  const app = createApp({ config: ctx.config, repos: ctx.repos, supervisor: ctx.supervisor });
  return { ...ctx, app };
}

async function login(app: ReturnType<typeof createApp>, username = 'demo', password = 'demo-password'): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  return String(res.body.token);
}

async function waitForSettled(app: ReturnType<typeof createApp>, token: string, runId: string) {
  for (let i = 0; i < 100; i += 1) {
    const res = await request(app).get('/api/runs/' + runId).set('Authorization', 'Bearer ' + token);
    if (['COMPLETED', 'AWAITING_HUMAN', 'FAILED'].includes(res.body.run.status)) return res.body;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Run did not settle');
}

describe('API', () => {
  it('requires authentication on case and run routes', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/cases')).status).toBe(401);
    expect((await request(app).get('/api/runs/anything')).status).toBe(401);
  });

  it('lists the five seeded cases', async () => {
    const { app } = setup();
    const token = await login(app);
    const res = await request(app).get('/api/cases').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.cases).toHaveLength(5);
  });

  it('runs a case end to end: 202, poll, trace and findings, human decision, audit', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const auth = { Authorization: 'Bearer ' + token };
    const borderline = caseByRef('CASE-1005');

    const started = await request(app)
      .post('/api/cases/' + borderline.id + '/runs')
      .set(auth)
      .send({ autonomyMode: 'EXCEPTION_ONLY' });
    expect(started.status).toBe(202);

    const body = await waitForSettled(app, token, started.body.runId);
    expect(body.run.status).toBe('AWAITING_HUMAN');
    expect(body.recommendation.decision).toBe('REFER');
    expect(body.trace.length).toBeGreaterThanOrEqual(4);
    expect(body.agents.map((a: { agent: string }) => a.agent)).toHaveLength(4);
    expect(body.gate.outcome).toBe('AWAITING_HUMAN');

    const decided = await request(app)
      .post('/api/runs/' + started.body.runId + '/decision')
      .set(auth)
      .send({ decision: 'REJECT', comment: 'Source of funds unclear' });
    expect(decided.status).toBe(200);

    const after = await request(app).get('/api/runs/' + started.body.runId).set(auth);
    expect(after.body.run.status).toBe('COMPLETED');
    expect(after.body.humanDecision).toMatchObject({ reviewer: 'demo', decision: 'REJECT', overrodeAi: true });
    expect(after.body.case.onboardingStatus).toBe('REJECTED');

    const audit = await request(app).get('/api/runs/' + started.body.runId + '/audit').set(auth);
    expect(audit.body.events.map((e: { type: string }) => e.type)).toContain('HUMAN_DECISION');
  });

  it('rejects a decision when the run is not awaiting a human (409)', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const auth = { Authorization: 'Bearer ' + token };
    const started = await request(app)
      .post('/api/cases/' + caseByRef('CASE-1001').id + '/runs')
      .set(auth)
      .send({ autonomyMode: 'EXCEPTION_ONLY' });
    await waitForSettled(app, token, started.body.runId);

    const res = await request(app).post('/api/runs/' + started.body.runId + '/decision').set(auth).send({ decision: 'APPROVE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATE');
  });

  it('enforces roles: an analyst cannot decide', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app, 'analyst-only', 'pw');
    const auth = { Authorization: 'Bearer ' + token };
    const started = await request(app)
      .post('/api/cases/' + caseByRef('CASE-1005').id + '/runs')
      .set(auth)
      .send({ autonomyMode: 'EXCEPTION_ONLY' });
    expect(started.status).toBe(202);
    await waitForSettled(app, token, started.body.runId);

    const res = await request(app).post('/api/runs/' + started.body.runId + '/decision').set(auth).send({ decision: 'APPROVE' });
    expect(res.status).toBe(403);
  });

  it('validates request bodies and returns the standard error shape', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const res = await request(app)
      .post('/api/cases/' + caseByRef('CASE-1001').id + '/runs')
      .set('Authorization', 'Bearer ' + token)
      .send({ autonomyMode: 'YOLO' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('shows a simulated agent failure in the trace and still reaches a human', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const started = await request(app)
      .post('/api/cases/' + caseByRef('CASE-1001').id + '/runs')
      .set('Authorization', 'Bearer ' + token)
      .send({ autonomyMode: 'EXCEPTION_ONLY', simulateFailure: { agent: 'RISK_INDICATOR', mode: 'THROW', failAttempts: 3 } });
    const body = await waitForSettled(app, token, started.body.runId);
    expect(body.run.status).toBe('AWAITING_HUMAN');
    const risk = body.agents.find((a: { agent: string }) => a.agent === 'RISK_INDICATOR');
    expect(risk).toMatchObject({ state: 'FAILED', attempts: 3 });
  });

  it('creates a case, rejects invalid and duplicate payloads', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const auth = { Authorization: 'Bearer ' + token };
    const { id: _id, ...sample } = (await request(app).get('/api/cases/' + caseByRef('CASE-1001').id).set(auth)).body.case;
    const fresh = { ...sample, reference: 'CASE-NEW-1' };
    delete (fresh as Record<string, unknown>)['onboardingStatus'];

    const created = await request(app).post('/api/cases').set(auth).send(fresh);
    expect(created.status).toBe(201);
    expect((await request(app).post('/api/cases').set(auth).send(fresh)).status).toBe(409);
    const invalid = await request(app).post('/api/cases').set(auth).send({ reference: 'X' });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('INVALID_CASE');
  });

  it('returns the finished run with ?wait=true', async () => {
    const { app, caseByRef } = setup();
    const token = await login(app);
    const auth = { Authorization: 'Bearer ' + token };
    const res = await request(app)
      .post('/api/cases/' + caseByRef('CASE-1001').id + '/runs?wait=true')
      .set(auth)
      .send({ autonomyMode: 'EXCEPTION_ONLY' });
    expect(res.status).toBe(200);
    const run = await request(app).get('/api/runs/' + res.body.runId).set(auth);
    expect(['COMPLETED', 'AWAITING_HUMAN']).toContain(run.body.run.status);
  });
});
