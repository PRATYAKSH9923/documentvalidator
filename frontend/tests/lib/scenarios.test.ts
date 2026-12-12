import { StartRunRequest } from '@dv/shared';
import { SCENARIOS, scenarioToSimulation } from '../../src/lib/scenarios';

describe('scenarios', () => {
  it('Normal run sends no simulation', () => {
    expect(scenarioToSimulation('NORMAL')).toBeUndefined();
  });
  it('maps each failure card to the expected payload', () => {
    expect(scenarioToSimulation('RETRY', 'RISK_INDICATOR')).toEqual({ agent: 'RISK_INDICATOR', mode: 'THROW', failAttempts: 1 });
    expect(scenarioToSimulation('MALFORMED')).toEqual({ agent: 'IDENTITY_CONSISTENCY', mode: 'MALFORMED', failAttempts: 1 });
    expect(scenarioToSimulation('TIMEOUT')).toMatchObject({ mode: 'TIMEOUT', failAttempts: 1 });
    expect(scenarioToSimulation('PERMANENT')?.failAttempts).toBeGreaterThanOrEqual(3);
  });
  it('every payload passes the shared StartRunRequest schema', () => {
    for (const s of SCENARIOS) {
      const simulateFailure = scenarioToSimulation(s.id);
      const body = { autonomyMode: 'EXCEPTION_ONLY', ...(simulateFailure ? { simulateFailure } : {}) };
      expect(StartRunRequest.safeParse(body).success).toBe(true);
    }
  });
  it('has five cards', () => {
    expect(SCENARIOS).toHaveLength(5);
  });
});
