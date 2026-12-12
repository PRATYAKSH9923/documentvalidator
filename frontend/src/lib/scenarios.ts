import type { AgentName, SimulatedFailure } from '@dv/shared';

export type ScenarioId = 'NORMAL' | 'RETRY' | 'MALFORMED' | 'TIMEOUT' | 'PERMANENT';

export interface Scenario {
  id: ScenarioId;
  title: string;
  description: string;
  /** True when the card offers an agent picker. */
  pickAgent: boolean;
}

export const SCENARIOS: readonly Scenario[] = [
  { id: 'NORMAL', title: 'Normal run', description: 'All agents succeed on the first attempt.', pickAgent: false },
  { id: 'RETRY', title: 'Agent recovers after a retry', description: 'The chosen agent throws once, then succeeds on the second attempt.', pickAgent: true },
  { id: 'MALFORMED', title: 'Malformed agent output', description: 'The chosen agent returns invalid data once; validation rejects it and the retry succeeds.', pickAgent: true },
  { id: 'TIMEOUT', title: 'Agent timeout', description: 'The chosen agent hangs once; the attempt times out and the retry succeeds.', pickAgent: true },
  { id: 'PERMANENT', title: 'Agent fails permanently', description: 'The chosen agent fails every attempt. Others finish, the recommendation is REFER and a human is asked.', pickAgent: true },
];

/** Agents that can be made to fail. The recommendation agent is excluded so a recommendation always exists. */
export const SIMULATABLE_AGENTS: readonly AgentName[] = ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR'];
export const DEFAULT_SIMULATED_AGENT: AgentName = 'IDENTITY_CONSISTENCY';

/** Larger than any sensible MAX_ATTEMPTS_PER_AGENT, so the agent never recovers. */
const PERMANENT_FAIL_ATTEMPTS = 10;

export function scenarioToSimulation(id: ScenarioId, agent: AgentName = DEFAULT_SIMULATED_AGENT): SimulatedFailure | undefined {
  switch (id) {
    case 'NORMAL':
      return undefined;
    case 'RETRY':
      return { agent, mode: 'THROW', failAttempts: 1 };
    case 'MALFORMED':
      return { agent, mode: 'MALFORMED', failAttempts: 1 };
    case 'TIMEOUT':
      return { agent, mode: 'TIMEOUT', failAttempts: 1 };
    case 'PERMANENT':
      return { agent, mode: 'THROW', failAttempts: PERMANENT_FAIL_ATTEMPTS };
    default: {
      const unreachable: never = id;
      throw new Error(`Unknown scenario: ${String(unreachable)}`);
    }
  }
}
