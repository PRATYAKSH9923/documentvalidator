import { describe, expect, it } from 'vitest';
import type { AutonomyMode, SimulatedFailure } from '../src/domain/workflow.js';
import { RunStateError } from '../src/orchestrator/errors.js';
import { createTestContext } from './helpers.js';

async function runCase(reference: string, mode: AutonomyMode, simulate?: SimulatedFailure) {
  const ctx = createTestContext();
  const caseRecord = ctx.caseByRef(reference);
  const run = ctx.supervisor.startRun(caseRecord.id, mode, 'tester');
  await ctx.supervisor.execute(run.id, simulate);
  return {
    ...ctx,
    caseRecord,
    run: ctx.repos.getRun(run.id),
    recommendation: ctx.repos.getRecommendation(run.id),
    action: ctx.repos.getActionForRun(run.id),
    executions: ctx.repos.listExecutions(run.id),
    freshCase: ctx.repos.getCase(caseRecord.id),
  };
}

describe('supervisor workflow', () => {
  it('clean case + EXCEPTION_ONLY is approved automatically', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY');
    expect(r.recommendation?.decision).toBe('APPROVE');
    expect(r.run?.status).toBe('COMPLETED');
    expect(r.run?.gateOutcome).toBe('AUTO_EXECUTED');
    expect(r.action).toMatchObject({ action: 'APPROVE_ONBOARDING', actor: 'system:auto-policy' });
    expect(r.freshCase?.onboardingStatus).toBe('APPROVED');
  });

  it('clean case + HUMAN_APPROVAL_REQUIRED waits for a human and commits nothing', async () => {
    const r = await runCase('CASE-1001', 'HUMAN_APPROVAL_REQUIRED');
    expect(r.recommendation?.decision).toBe('APPROVE');
    expect(r.run?.status).toBe('AWAITING_HUMAN');
    expect(r.action).toBeUndefined();
    expect(r.freshCase?.onboardingStatus).toBe('PENDING');
  });

  it('sanctions case is never approved: auto-rejected, or held for a human in approval mode', async () => {
    const auto = await runCase('CASE-1004', 'EXCEPTION_ONLY');
    expect(auto.recommendation?.decision).toBe('REJECT');
    expect(auto.run?.status).toBe('COMPLETED');
    expect(auto.freshCase?.onboardingStatus).toBe('REJECTED');

    const manual = await runCase('CASE-1004', 'HUMAN_APPROVAL_REQUIRED');
    expect(manual.recommendation?.decision).toBe('REJECT');
    expect(manual.run?.status).toBe('AWAITING_HUMAN');
    expect(manual.action).toBeUndefined();
  });

  it('borderline case + EXCEPTION_ONLY is referred to a human', async () => {
    const r = await runCase('CASE-1005', 'EXCEPTION_ONLY');
    expect(r.recommendation?.decision).toBe('REFER');
    expect(r.run?.status).toBe('AWAITING_HUMAN');
    expect(r.run?.gateReasons.join(' ')).toContain('REFER');
    expect(r.action).toBeUndefined();
  });

  it('runs the three analysis agents in the same stage before the recommendation', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY');
    const stages = r.executions.map((e) => e.stage);
    expect(stages.filter((s) => s === 'ANALYSIS')).toHaveLength(3);
    expect(stages[stages.length - 1]).toBe('RECOMMENDATION');
  });
});

describe('failure handling', () => {
  it('retries a throwing agent three times, finishes the others, and forces a human REFER', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY', { agent: 'RISK_INDICATOR', mode: 'THROW', failAttempts: 5 });
    const risk = r.executions.filter((e) => e.agent === 'RISK_INDICATOR');
    expect(risk).toHaveLength(3);
    expect(risk.every((e) => e.status === 'ERROR')).toBe(true);
    expect(r.executions.filter((e) => e.agent === 'DOCUMENT_COMPLETENESS' && e.status === 'OK')).toHaveLength(1);
    expect(r.executions.filter((e) => e.agent === 'IDENTITY_CONSISTENCY' && e.status === 'OK')).toHaveLength(1);
    expect(r.recommendation?.decision).toBe('REFER');
    expect(r.run?.status).toBe('AWAITING_HUMAN');
    expect(r.run?.gateReasons.join(' ')).toContain('RISK_INDICATOR');
  });

  it('rejects malformed output with the schema and retries until it recovers', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY', { agent: 'DOCUMENT_COMPLETENESS', mode: 'MALFORMED', failAttempts: 2 });
    const doc = r.executions.filter((e) => e.agent === 'DOCUMENT_COMPLETENESS');
    expect(doc.map((e) => e.status)).toEqual(['INVALID_OUTPUT', 'INVALID_OUTPUT', 'OK']);
    expect(r.recommendation?.decision).toBe('APPROVE');
    expect(r.run?.status).toBe('COMPLETED');
  });

  it('treats a timeout as a failed attempt', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY', { agent: 'IDENTITY_CONSISTENCY', mode: 'TIMEOUT', failAttempts: 1 });
    const identity = r.executions.filter((e) => e.agent === 'IDENTITY_CONSISTENCY');
    expect(identity.map((e) => e.status)).toEqual(['TIMEOUT', 'OK']);
  });

  it('falls back to a safe REFER when the Recommendation agent itself fails', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY', { agent: 'RECOMMENDATION', mode: 'THROW', failAttempts: 5 });
    expect(r.recommendation?.decision).toBe('REFER');
    expect(r.run?.status).toBe('AWAITING_HUMAN');
    expect(r.action).toBeUndefined();
  });
});

describe('human decisions', () => {
  it('commits a human decision, records the override, and rejects a second decision', async () => {
    const r = await runCase('CASE-1005', 'EXCEPTION_ONLY');
    expect(r.run?.status).toBe('AWAITING_HUMAN');

    r.supervisor.decide(r.run!.id, 'reviewer-1', 'APPROVE', 'Verified source of funds');
    const human = r.repos.getHumanDecision(r.run!.id);
    expect(human).toMatchObject({ reviewer: 'reviewer-1', decision: 'APPROVE', overrodeAi: true });
    expect(r.repos.getActionForRun(r.run!.id)).toMatchObject({ actor: 'reviewer-1', action: 'APPROVE_ONBOARDING' });
    expect(r.repos.getCase(r.caseRecord.id)?.onboardingStatus).toBe('APPROVED');
    expect(r.repos.getRun(r.run!.id)?.status).toBe('COMPLETED');

    expect(() => r.supervisor.decide(r.run!.id, 'reviewer-2', 'REJECT', null)).toThrow(RunStateError);
  });

  it('rejects a decision on a run that is not awaiting a human', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY');
    expect(r.run?.status).toBe('COMPLETED');
    expect(() => r.supervisor.decide(r.run!.id, 'reviewer-1', 'REJECT', null)).toThrow(RunStateError);
  });
});

describe('audit trail', () => {
  it('records the run lifecycle as append-only events', async () => {
    const r = await runCase('CASE-1001', 'EXCEPTION_ONLY');
    const types = r.repos.listAudit(r.run!.id).map((e) => e.type);
    expect(types).toEqual(
      expect.arrayContaining(['RUN_CREATED', 'RUN_STARTED', 'AGENT_RESULT', 'RECOMMENDATION_PRODUCED', 'GATE_DECIDED', 'ACTION_EXECUTED']),
    );
  });
});
