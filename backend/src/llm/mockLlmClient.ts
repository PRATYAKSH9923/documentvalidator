import type { Finding } from '../domain/contracts.js';
import { severityRank } from '../agents/tools.js';
import {
  AnalysisEvidence,
  RecommendationEvidence,
  type AnalysisJudgement,
  type LlmClient,
  type LlmRequest,
  type RecommendationJudgement,
} from './llmClient.js';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Deterministic stand-in for a real model. It reasons only over the evidence it is
 * given, so the system behaves realistically with no API key. A real provider would
 * implement the same LlmClient interface.
 */
export class MockLlmClient implements LlmClient {
  constructor(private readonly latencyMs = 60) {}

  async complete(request: LlmRequest): Promise<unknown> {
    if (this.latencyMs > 0) await sleep(this.latencyMs);

    switch (request.simulate) {
      case 'THROW':
        throw new Error('Simulated provider error');
      case 'MALFORMED':
        return { unexpected: 'this is not the requested structure' };
      case 'TIMEOUT':
        return new Promise<never>((_resolve, reject) => {
          request.signal.addEventListener('abort', () => reject(new Error('Aborted')));
        });
      case undefined:
        break;
    }

    if (request.agent === 'RECOMMENDATION') {
      return this.recommend(RecommendationEvidence.parse(request.evidence));
    }
    return this.judgeAnalysis(AnalysisEvidence.parse(request.evidence));
  }

  private judgeAnalysis(evidence: AnalysisEvidence): AnalysisJudgement {
    const issues = evidence.findings.filter((f) => severityRank(f.severity) >= severityRank('LOW'));
    // Ambiguous (MEDIUM) findings lower confidence; hard facts (HIGH and above) do not.
    const ambiguous = evidence.findings.filter((f) => f.severity === 'MEDIUM').length;
    const confidence = Math.max(0.6, Math.round((0.95 - 0.05 * ambiguous) * 100) / 100);
    const summary =
      issues.length === 0
        ? evidence.subject + ': no issues found.'
        : evidence.subject + ': ' + issues.length + ' issue(s) found. ' + issues.map((f) => f.message).join('; ') + '.';
    return { summary, confidence };
  }

  private recommend(evidence: RecommendationEvidence): RecommendationJudgement {
    const upstream = [evidence.documentCompleteness, evidence.identityConsistency, evidence.riskAssessment];
    const findings: Finding[] = upstream.flatMap((r) => r.findings);
    const critical = findings.filter((f) => f.severity === 'CRITICAL');
    const blocking = findings.filter((f) => severityRank(f.severity) >= severityRank('MEDIUM'));
    const confidence = Math.min(...upstream.map((r) => r.confidence));

    if (critical.length > 0) {
      return {
        decision: 'REJECT',
        rationale: critical.map((f) => ({ statement: f.message, citedFindingCodes: [f.code] })),
        confidence,
        summary: 'Reject: a critical finding makes onboarding unacceptable.',
        proposedAction: 'Reject onboarding and escalate to the financial crime team.',
      };
    }
    if (blocking.length > 0 || evidence.riskAssessment.riskLevel !== 'LOW') {
      return {
        decision: 'REFER',
        rationale: blocking.map((f) => ({ statement: f.message, citedFindingCodes: [f.code] })),
        confidence,
        summary: 'Refer to manual review: ' + blocking.length + ' issue(s) need a human decision.',
        proposedAction: 'Refer to manual review: ' + blocking.map((f) => f.message).join('; ') + '.',
      };
    }
    return {
      decision: 'APPROVE',
      rationale: [
        {
          statement: 'Documents are complete, identity details are consistent and risk is low.',
          citedFindingCodes: upstream.flatMap((r) => r.findings.filter((f) => f.severity === 'INFO').map((f) => f.code)),
        },
      ],
      confidence,
      summary: 'Approve: no blocking findings.',
      proposedAction: 'Approve onboarding and activate the account.',
    };
  }
}
