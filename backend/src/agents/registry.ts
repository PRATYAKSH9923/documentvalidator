import { documentCompletenessAgent } from './documentCompleteness.js';
import { identityConsistencyAgent } from './identityConsistency.js';
import { recommendationAgent } from './recommendation.js';
import { riskIndicatorAgent } from './riskIndicator.js';

/** Independent agents: the supervisor runs these concurrently. */
export const analysisAgents = {
  documentCompleteness: documentCompletenessAgent,
  identityConsistency: identityConsistencyAgent,
  riskIndicator: riskIndicatorAgent,
} as const;

export { recommendationAgent };

export const agentCatalog = [
  documentCompletenessAgent,
  identityConsistencyAgent,
  riskIndicatorAgent,
  recommendationAgent,
].map((a) => ({ name: a.name, goal: a.goal, role: a.role }));
