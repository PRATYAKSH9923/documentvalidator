import { z } from 'zod';
import {
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RecommendationOutput,
  RiskAssessmentOutput,
  type Decision,
} from '../domain/contracts.js';
import { RecommendationJudgement } from '../llm/llmClient.js';
import { failureBase, type Agent } from './agent.js';
import { severityRank } from './tools.js';

export const RecommendationInput = z.object({
  documentCompleteness: DocumentCompletenessOutput,
  identityConsistency: IdentityConsistencyOutput,
  riskAssessment: RiskAssessmentOutput,
});
export type RecommendationInput = z.infer<typeof RecommendationInput>;

type Rationale = RecommendationOutput['rationale'];

/**
 * Hard guardrails, applied AFTER the model so it cannot talk its way past them.
 * They can only make the outcome more conservative.
 */
export function applyGuardrails(
  proposed: Decision,
  input: RecommendationInput,
): { decision: Decision; notes: Rationale } {
  const upstream = [input.documentCompleteness, input.identityConsistency, input.riskAssessment];
  const allFindings = upstream.flatMap((r) => r.findings);
  const notes: Rationale = [];
  let decision = proposed;

  const unhealthy = upstream.filter((r) => r.status !== 'OK');
  if (unhealthy.length > 0 && decision !== 'REFER') {
    decision = 'REFER';
    notes.push({
      statement: 'Guardrail: an upstream agent failed or was degraded, so the case cannot be decided automatically.',
      citedFindingCodes: unhealthy.map((r) => 'AGENT_FAILED_' + r.agent),
    });
  }

  const critical = allFindings.filter((f) => f.severity === 'CRITICAL');
  if (critical.length > 0 && decision === 'APPROVE') {
    decision = 'REFER';
    notes.push({
      statement: 'Guardrail: a critical finding (for example a sanctions hit) can never be approved.',
      citedFindingCodes: critical.map((f) => f.code),
    });
  }

  const high = allFindings.filter((f) => severityRank(f.severity) >= severityRank('HIGH'));
  if (high.length > 0 && decision === 'APPROVE') {
    decision = 'REFER';
    notes.push({
      statement: 'Guardrail: an approval cannot stand with a HIGH severity finding.',
      citedFindingCodes: high.map((f) => f.code),
    });
  }

  return { decision, notes };
}

export const recommendationAgent: Agent<RecommendationInput, RecommendationOutput> = {
  name: 'RECOMMENDATION',
  goal: 'Consolidate the three analysis results into APPROVE, REJECT or REFER, with a cited explanation.',
  role: 'Senior reviewer. Sees only the upstream agent outputs, never the raw case. Recommends; does not act.',
  inputSchema: RecommendationInput,
  outputSchema: RecommendationOutput,

  selectInput: (state) =>
    RecommendationInput.parse({
      documentCompleteness: state.documentCompleteness,
      identityConsistency: state.identityConsistency,
      riskAssessment: state.riskAssessment,
    }),

  async run(input, ctx) {
    const raw = await ctx.llm.complete({
      agent: 'RECOMMENDATION',
      task: 'Recommend APPROVE, REJECT or REFER with cited rationale, a summary, a proposed action and your confidence.',
      evidence: input,
      signal: ctx.signal,
      simulate: ctx.simulate,
    });

    const judgement = RecommendationJudgement.safeParse(raw);
    // Malformed model output is passed on untouched so the orchestrator's schema check rejects it and retries.
    if (!judgement.success) return raw;

    const { decision, notes } = applyGuardrails(judgement.data.decision, input);
    const overridden = decision !== judgement.data.decision;
    return {
      agent: 'RECOMMENDATION',
      status: 'OK',
      findings: [
        {
          code: 'RECOMMENDATION_' + decision,
          severity: 'INFO',
          message: judgement.data.summary,
          evidence: overridden ? ['model proposed ' + judgement.data.decision + ', guardrail changed it to ' + decision] : [],
        },
      ],
      confidence: judgement.data.confidence,
      summary: judgement.data.summary,
      decision,
      rationale: [...judgement.data.rationale, ...notes],
      proposedAction: overridden ? 'Refer to manual review: guardrail triggered.' : judgement.data.proposedAction,
    };
  },

  /** Deterministic safe fallback: never decide automatically when the recommender itself failed. */
  fallback: (reason) => ({
    agent: 'RECOMMENDATION',
    ...failureBase('RECOMMENDATION', reason, 'DEGRADED'),
    decision: 'REFER',
    rationale: [
      {
        statement: 'Recommendation agent unavailable; defaulting to manual review.',
        citedFindingCodes: ['AGENT_FAILED_RECOMMENDATION'],
      },
    ],
    proposedAction: 'Refer to manual review: the automated recommendation could not be produced.',
  }),
};
