import { describe, expect, it } from 'vitest';
import { applyGuardrails } from '../src/agents/recommendation.js';
import type {
  DocumentCompletenessOutput,
  Finding,
  IdentityConsistencyOutput,
  RecommendationOutput,
  RiskAssessmentOutput,
} from '../src/domain/contracts.js';
import { evaluateGate, type PolicyConfig } from '../src/orchestrator/policy.js';

const policy: PolicyConfig = { autoMinConfidence: 0.8, autoExecutableDecisions: ['APPROVE', 'REJECT'] };

const base: { status: 'OK'; findings: Finding[]; confidence: number; summary: string } = {
  status: 'OK',
  findings: [],
  confidence: 0.95,
  summary: 's',
};
const doc: DocumentCompletenessOutput = {
  ...base, agent: 'DOCUMENT_COMPLETENESS', requiredDocuments: [], missingDocuments: [], expiredDocuments: [], isComplete: true,
};
const identity: IdentityConsistencyOutput = { ...base, agent: 'IDENTITY_CONSISTENCY', mismatches: [], isConsistent: true };
const risk: RiskAssessmentOutput = { ...base, agent: 'RISK_INDICATOR', riskScore: 0, riskLevel: 'LOW', triggeredIndicators: [] };

function recommendation(overrides: Partial<RecommendationOutput>): RecommendationOutput {
  return {
    agent: 'RECOMMENDATION', status: 'OK', findings: [], confidence: 0.95, summary: 's',
    decision: 'APPROVE', rationale: [], proposedAction: 'a', ...overrides,
  };
}

const high = { code: 'X_HIGH', severity: 'HIGH' as const, message: 'm', evidence: [] };

describe('policy gate', () => {
  it('always waits for a human in HUMAN_APPROVAL_REQUIRED', () => {
    const gate = evaluateGate({ mode: 'HUMAN_APPROVAL_REQUIRED', recommendation: recommendation({}), analysis: [doc, identity, risk] }, policy);
    expect(gate.outcome).toBe('AWAITING_HUMAN');
  });

  it('auto-executes a clear-cut approval in EXCEPTION_ONLY', () => {
    const gate = evaluateGate({ mode: 'EXCEPTION_ONLY', recommendation: recommendation({}), analysis: [doc, identity, risk] }, policy);
    expect(gate.outcome).toBe('AUTO_EXECUTED');
  });

  it('sends low confidence, REFER, degraded agents and conflicting signals to a human', () => {
    const run = (rec: RecommendationOutput, analysis = [doc, identity, risk]) =>
      evaluateGate({ mode: 'EXCEPTION_ONLY', recommendation: rec, analysis }, policy).outcome;

    expect(run(recommendation({ confidence: 0.5 }))).toBe('AWAITING_HUMAN');
    expect(run(recommendation({ decision: 'REFER' }))).toBe('AWAITING_HUMAN');
    expect(run(recommendation({ status: 'DEGRADED' }))).toBe('AWAITING_HUMAN');
    expect(run(recommendation({}), [doc, identity, { ...risk, status: 'FAILED' }])).toBe('AWAITING_HUMAN');
    expect(run(recommendation({ decision: 'APPROVE' }), [{ ...doc, findings: [high] }, identity, risk])).toBe('AWAITING_HUMAN');
    expect(run(recommendation({ decision: 'REJECT' }))).toBe('AWAITING_HUMAN');
  });

  it('honours the configurable envelope of automatic decisions', () => {
    const narrow: PolicyConfig = { ...policy, autoExecutableDecisions: ['REJECT'] };
    const gate = evaluateGate({ mode: 'EXCEPTION_ONLY', recommendation: recommendation({}), analysis: [doc, identity, risk] }, narrow);
    expect(gate.outcome).toBe('AWAITING_HUMAN');
  });
});

describe('recommendation guardrails', () => {
  const input = { documentCompleteness: doc, identityConsistency: identity, riskAssessment: risk };

  it('never lets a critical finding be approved', () => {
    const critical = { code: 'RISK_SANCTIONS_HIT', severity: 'CRITICAL' as const, message: 'm', evidence: [] };
    const result = applyGuardrails('APPROVE', { ...input, riskAssessment: { ...risk, findings: [critical] } });
    expect(result.decision).toBe('REFER');
    expect(result.notes[0]?.citedFindingCodes).toContain('RISK_SANCTIONS_HIT');
  });

  it('forces REFER when any upstream agent failed', () => {
    const result = applyGuardrails('APPROVE', { ...input, identityConsistency: { ...identity, status: 'FAILED' } });
    expect(result.decision).toBe('REFER');
  });

  it('leaves a clean approval alone', () => {
    expect(applyGuardrails('APPROVE', input).decision).toBe('APPROVE');
  });
});
