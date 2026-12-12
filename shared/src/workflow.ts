import { z } from 'zod';
import type { OnboardingCase } from './case.js';
import { AgentName } from './contracts.js';
import type {
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RecommendationOutput,
  RiskAssessmentOutput,
} from './contracts.js';

export const AutonomyMode = z.enum(['HUMAN_APPROVAL_REQUIRED', 'EXCEPTION_ONLY']);
export type AutonomyMode = z.infer<typeof AutonomyMode>;

export const RunStatus = z.enum([
  'PENDING',
  'ANALYSIS',
  'RECOMMENDATION',
  'POLICY_GATE',
  'AWAITING_HUMAN',
  'COMPLETED',
  'FAILED',
]);
export type RunStatus = z.infer<typeof RunStatus>;

export const GateOutcome = z.enum(['AWAITING_HUMAN', 'AUTO_EXECUTED']);
export type GateOutcome = z.infer<typeof GateOutcome>;

export interface GateDecision {
  outcome: GateOutcome;
  reasons: string[];
}

export const SimulatedFailure = z.object({
  agent: AgentName,
  mode: z.enum(['THROW', 'MALFORMED', 'TIMEOUT']),
  failAttempts: z.number().int().min(1).max(10),
});
export type SimulatedFailure = z.infer<typeof SimulatedFailure>;

/** Blackboard owned by the supervisor. Agents only ever see what selectInput hands them. */
export interface WorkflowState {
  readonly runId: string;
  readonly case: OnboardingCase;
  documentCompleteness?: DocumentCompletenessOutput;
  identityConsistency?: IdentityConsistencyOutput;
  riskAssessment?: RiskAssessmentOutput;
  recommendation?: RecommendationOutput;
  gate?: GateDecision;
}
