import type { Decision, RecommendationOutput, AnalysisOutput } from '../domain/contracts.js';
import type { AutonomyMode, GateDecision } from '../domain/workflow.js';
import { severityRank } from '../agents/tools.js';

/** Everything that controls how much the system may do on its own. Configuration, not code. */
export interface PolicyConfig {
  autoMinConfidence: number;
  autoExecutableDecisions: Decision[];
}

export interface GateInput {
  mode: AutonomyMode;
  recommendation: RecommendationOutput;
  analysis: AnalysisOutput[];
}

/**
 * The policy gate decides WHO may act on a recommendation. It is pure: same input, same output.
 *  - HUMAN_APPROVAL_REQUIRED: a human always decides.
 *  - EXCEPTION_ONLY: clear-cut cases execute automatically; any exception goes to a human.
 */
export function evaluateGate(input: GateInput, policy: PolicyConfig): GateDecision {
  if (input.mode === 'HUMAN_APPROVAL_REQUIRED') {
    return { outcome: 'AWAITING_HUMAN', reasons: ['Autonomy mode requires human approval for every case'] };
  }

  const { recommendation } = input;
  const everyAgent = [...input.analysis, recommendation];
  const allFindings = input.analysis.flatMap((a) => a.findings);
  const hasHigh = allFindings.some((f) => severityRank(f.severity) >= severityRank('HIGH'));
  const exceptions: string[] = [];

  if (recommendation.decision === 'REFER') {
    exceptions.push('Recommendation is REFER');
  }
  for (const agent of everyAgent) {
    if (agent.status !== 'OK') exceptions.push('Agent ' + agent.agent + ' is ' + agent.status);
  }
  if (recommendation.confidence < policy.autoMinConfidence) {
    exceptions.push(
      'Confidence ' + recommendation.confidence + ' is below the auto-execute minimum ' + policy.autoMinConfidence,
    );
  }
  if (recommendation.decision === 'APPROVE' && hasHigh) {
    exceptions.push('Conflicting signals: APPROVE recommended despite a HIGH or CRITICAL finding');
  }
  if (recommendation.decision === 'REJECT' && !hasHigh) {
    exceptions.push('Conflicting signals: REJECT recommended without a HIGH or CRITICAL finding to justify it');
  }
  if (!policy.autoExecutableDecisions.includes(recommendation.decision)) {
    exceptions.push('Policy does not allow automatic ' + recommendation.decision);
  }

  if (exceptions.length > 0) return { outcome: 'AWAITING_HUMAN', reasons: exceptions };
  return {
    outcome: 'AUTO_EXECUTED',
    reasons: [
      'Clear-cut ' + recommendation.decision + ' at confidence ' + recommendation.confidence + ', no exception triggered',
    ],
  };
}
