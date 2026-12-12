import { z } from 'zod';
import {
  AgentName,
  Decision,
  DocumentCompletenessOutput,
  Finding,
  IdentityConsistencyOutput,
  RiskAssessmentOutput,
} from '../domain/contracts.js';
import type { SimulatedFailure } from '../domain/workflow.js';

/** What an analysis agent hands the model: the evidence its deterministic tools gathered. */
export const AnalysisEvidence = z.object({
  subject: z.string(),
  findings: z.array(Finding),
});
export type AnalysisEvidence = z.infer<typeof AnalysisEvidence>;

/** What the Recommendation agent hands the model: the three upstream outputs, nothing else. */
export const RecommendationEvidence = z.object({
  documentCompleteness: DocumentCompletenessOutput,
  identityConsistency: IdentityConsistencyOutput,
  riskAssessment: RiskAssessmentOutput,
});
export type RecommendationEvidence = z.infer<typeof RecommendationEvidence>;

export const AnalysisJudgement = z.object({
  summary: z.string().min(1),
  confidence: z.number().min(0).max(1),
});
export type AnalysisJudgement = z.infer<typeof AnalysisJudgement>;

export const RecommendationJudgement = z.object({
  decision: Decision,
  rationale: z.array(z.object({ statement: z.string().min(1), citedFindingCodes: z.array(z.string()) })),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
  proposedAction: z.string().min(1),
});
export type RecommendationJudgement = z.infer<typeof RecommendationJudgement>;

export interface LlmRequest {
  agent: AgentName;
  task: string;
  evidence: unknown;
  signal: AbortSignal;
  /** Test and demo hook: makes the client misbehave deliberately. */
  simulate?: SimulatedFailure['mode'];
}

/**
 * Provider-neutral model interface. The response is deliberately `unknown`:
 * nothing the model returns is trusted until a schema has validated it.
 */
export interface LlmClient {
  complete(request: LlmRequest): Promise<unknown>;
}
