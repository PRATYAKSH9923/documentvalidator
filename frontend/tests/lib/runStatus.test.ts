import { RunStatus } from '@dv/shared';
import { isTerminal, runStatusLabel, runStatusTone } from '../../src/lib/runStatus';

describe('runStatus', () => {
  it('treats AWAITING_HUMAN, COMPLETED and FAILED as terminal', () => {
    for (const s of ['AWAITING_HUMAN', 'COMPLETED', 'FAILED'] as const) expect(isTerminal(s)).toBe(true);
    for (const s of ['PENDING', 'ANALYSIS', 'RECOMMENDATION', 'POLICY_GATE'] as const) expect(isTerminal(s)).toBe(false);
  });
  it('maps every status to a label and a tone', () => {
    for (const s of RunStatus.options) {
      expect(runStatusLabel(s).length).toBeGreaterThan(0);
      expect(['neutral', 'info', 'success', 'warning', 'danger']).toContain(runStatusTone(s));
    }
  });
});
