import type { AgentSummaryDto, RecommendationDto, RunDetailResponse } from '@dv/shared';

export const okAgent = (agent: AgentSummaryDto['agent'], extra: Partial<AgentSummaryDto> = {}): AgentSummaryDto => ({
  agent,
  state: 'OK',
  attempts: 1,
  error: null,
  output: {
    agent: 'RISK_INDICATOR',
    status: 'OK',
    confidence: 0.9,
    summary: 'Looks fine',
    findings: [{ code: 'RISK_LOW', severity: 'LOW', message: 'Low risk', evidence: ['pep=false'] }],
    riskScore: 10,
    riskLevel: 'LOW',
    triggeredIndicators: [],
  },
  ...extra,
});

export const recommendation: RecommendationDto = {
  runId: 'r1',
  decision: 'APPROVE',
  confidence: 0.92,
  rationale: [{ statement: 'All good', citedFindingCodes: ['RISK_LOW'] }],
  proposedAction: 'Approve onboarding',
};

export function runDetail(over: Partial<RunDetailResponse> = {}): RunDetailResponse {
  return {
    run: { id: 'r1', caseId: 'c1', autonomyMode: 'EXCEPTION_ONLY', status: 'COMPLETED', currentStep: 'DONE', gateOutcome: 'AUTO_EXECUTED', gateReasons: ['clear approve'], startedBy: 'demo', startedAt: '2026-12-12T10:00:00Z', endedAt: '2026-12-12T10:00:01Z' },
    case: { id: 'c1', reference: 'CASE-1', onboardingStatus: 'APPROVED' },
    trace: [],
    agents: [okAgent('DOCUMENT_COMPLETENESS'), okAgent('IDENTITY_CONSISTENCY'), okAgent('RISK_INDICATOR'), okAgent('RECOMMENDATION')],
    recommendation,
    gate: { outcome: 'AUTO_EXECUTED', reasons: ['clear approve'] },
    humanDecision: null,
    action: null,
    ...over,
  };
}
