import type { OnboardingStatus } from '../domain/case.js';
import type { Decision } from '../domain/contracts.js';
import type { Repositories } from '../db/repositories.js';

export const SYSTEM_ACTOR = 'system:auto-policy';

const ACTIONS: Record<Decision, { action: string; status: OnboardingStatus }> = {
  APPROVE: { action: 'APPROVE_ONBOARDING', status: 'APPROVED' },
  REJECT: { action: 'REJECT_ONBOARDING', status: 'REJECTED' },
  REFER: { action: 'ESCALATE_TO_MANUAL_REVIEW', status: 'IN_REVIEW' },
};

/**
 * The only code allowed to change a case's onboarding status.
 * Agents recommend; the policy gate or an authenticated human decides who commits.
 */
export class ActionExecutor {
  constructor(private readonly repos: Repositories) {}

  execute(runId: string, caseId: string, decision: Decision, actor: string): void {
    const { action, status } = ACTIONS[decision];
    this.repos.setOnboardingStatus(caseId, status);
    this.repos.insertAction({ runId, caseId, action, actor });
    this.repos.audit(runId, 'ACTION_EXECUTED', actor, { action, onboardingStatus: status });
  }
}
