import { analysisAgents, recommendationAgent } from '../agents/registry.js';
import { ActionExecutor, SYSTEM_ACTOR } from '../actions/actionExecutor.js';
import type { Config } from '../config.js';
import type { Repositories, RunRecord } from '../db/repositories.js';
import type { AnalysisOutput, Decision } from '../domain/contracts.js';
import type { AutonomyMode, SimulatedFailure, WorkflowState } from '../domain/workflow.js';
import type { LlmClient } from '../llm/llmClient.js';
import { NotFoundError, RunLimitError, RunStateError } from './errors.js';
import { evaluateGate, type PolicyConfig } from './policy.js';
import { runAgent, type RunAgentDeps } from './runAgent.js';

export interface SupervisorDeps {
  repos: Repositories;
  llm: LlmClient;
  config: Config;
  now?: () => Date;
}

type Step = 'ANALYSIS' | 'RECOMMENDATION' | 'POLICY_GATE' | 'DONE';

/**
 * Decides the next step purely from the workflow state, so hand-offs are
 * controlled in one place and the run provably terminates.
 */
export function nextStep(state: WorkflowState): Step {
  if (!state.documentCompleteness || !state.identityConsistency || !state.riskAssessment) return 'ANALYSIS';
  if (!state.recommendation) return 'RECOMMENDATION';
  if (!state.gate) return 'POLICY_GATE';
  return 'DONE';
}

/**
 * The supervisor owns workflow state and every hand-off. Agents never call each other
 * and never act: they return results, and only the policy gate or a human commits a decision.
 */
export class Supervisor {
  private readonly repos: Repositories;
  private readonly executor: ActionExecutor;
  private readonly now: () => Date;
  private readonly policy: PolicyConfig;
  private readonly agentDeps: RunAgentDeps;

  constructor(private readonly deps: SupervisorDeps) {
    this.repos = deps.repos;
    this.executor = new ActionExecutor(deps.repos);
    this.now = deps.now ?? (() => new Date());
    this.policy = {
      autoMinConfidence: deps.config.AUTO_MIN_CONFIDENCE,
      autoExecutableDecisions: deps.config.AUTO_EXECUTABLE_DECISIONS,
    };
    this.agentDeps = {
      repos: deps.repos,
      llm: deps.llm,
      now: this.now,
      settings: {
        maxAttempts: deps.config.MAX_ATTEMPTS_PER_AGENT,
        timeoutMs: deps.config.AGENT_TIMEOUT_MS,
        backoffMs: deps.config.RETRY_BACKOFF_MS,
      },
    };
  }

  /** Creates the run row and returns at once; call execute() to drive it. */
  startRun(caseId: string, mode: AutonomyMode, startedBy: string): RunRecord {
    if (!this.repos.getCase(caseId)) throw new NotFoundError('Case not found');
    const run = this.repos.createRun(caseId, mode, startedBy);
    this.repos.audit(run.id, 'RUN_CREATED', startedBy, { caseId, autonomyMode: mode });
    return run;
  }

  /** Drives the workflow to a terminal or awaiting-human state. Never throws: failures are recorded on the run. */
  async execute(runId: string, simulate?: SimulatedFailure): Promise<void> {
    const run = this.repos.getRun(runId);
    const caseRecord = run ? this.repos.getCase(run.caseId) : undefined;
    if (!run || !caseRecord) throw new NotFoundError('Run not found');

    const state: WorkflowState = { runId, case: caseRecord.payload };
    const deadline = Date.now() + this.deps.config.RUN_DEADLINE_MS;
    this.repos.audit(runId, 'RUN_STARTED', run.startedBy, { simulateFailure: simulate ?? null });

    try {
      let steps = 0;
      for (let next = nextStep(state); next !== 'DONE'; next = nextStep(state)) {
        steps += 1;
        if (steps > this.deps.config.MAX_STEPS) throw new RunLimitError('MAX_STEPS exceeded');
        if (Date.now() > deadline) throw new RunLimitError('RUN_DEADLINE_MS exceeded');

        if (next === 'ANALYSIS') await this.analysisStage(state, simulate);
        else if (next === 'RECOMMENDATION') await this.recommendationStage(state, simulate);
        else this.gateStage(state, run, caseRecord.id);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.repos.updateRun(runId, { status: 'FAILED', currentStep: 'FAILED', ended: true });
      this.repos.audit(runId, 'RUN_FAILED', 'system:supervisor', { error: message });
    }
  }

  /** Independent work runs concurrently; one agent failing does not cancel the others. */
  private async analysisStage(state: WorkflowState, simulate?: SimulatedFailure): Promise<void> {
    this.repos.updateRun(state.runId, { status: 'ANALYSIS', currentStep: 'ANALYSIS' });
    const { documentCompleteness, identityConsistency, riskIndicator } = analysisAgents;

    const [dc, ic, ri] = await Promise.allSettled([
      runAgent(documentCompleteness, state, 'ANALYSIS', this.agentDeps, simulate),
      runAgent(identityConsistency, state, 'ANALYSIS', this.agentDeps, simulate),
      runAgent(riskIndicator, state, 'ANALYSIS', this.agentDeps, simulate),
    ]);

    // runAgent converts agent failures into typed fallbacks, so a rejection here means a bug in the wrapper itself.
    const settle = <T>(r: PromiseSettledResult<{ result: T }>, fallback: (reason: string) => T): T =>
      r.status === 'fulfilled' ? r.value.result : fallback(r.reason instanceof Error ? r.reason.message : String(r.reason));

    state.documentCompleteness = settle(dc, documentCompleteness.fallback);
    state.identityConsistency = settle(ic, identityConsistency.fallback);
    state.riskAssessment = settle(ri, riskIndicator.fallback);

    for (const result of [state.documentCompleteness, state.identityConsistency, state.riskAssessment]) {
      this.repos.audit(state.runId, 'AGENT_RESULT', 'agent:' + result.agent, {
        status: result.status,
        confidence: result.confidence,
        findingCodes: result.findings.map((f) => f.code),
      });
    }
  }

  private async recommendationStage(state: WorkflowState, simulate?: SimulatedFailure): Promise<void> {
    this.repos.updateRun(state.runId, { status: 'RECOMMENDATION', currentStep: 'RECOMMENDATION' });
    const { result } = await runAgent(recommendationAgent, state, 'RECOMMENDATION', this.agentDeps, simulate);
    state.recommendation = result;
    this.repos.saveRecommendation({
      runId: state.runId,
      decision: result.decision,
      confidence: result.confidence,
      rationale: result.rationale,
      proposedAction: result.proposedAction,
    });
    this.repos.audit(state.runId, 'RECOMMENDATION_PRODUCED', 'agent:RECOMMENDATION', {
      decision: result.decision,
      status: result.status,
      confidence: result.confidence,
    });
  }

  private gateStage(state: WorkflowState, run: RunRecord, caseId: string): void {
    const { documentCompleteness, identityConsistency, riskAssessment, recommendation } = state;
    if (!documentCompleteness || !identityConsistency || !riskAssessment || !recommendation) {
      throw new RunStateError('Policy gate reached without all upstream results');
    }
    this.repos.updateRun(state.runId, { status: 'POLICY_GATE', currentStep: 'POLICY_GATE' });

    const analysis: AnalysisOutput[] = [documentCompleteness, identityConsistency, riskAssessment];
    const gate = evaluateGate({ mode: run.autonomyMode, recommendation, analysis }, this.policy);
    state.gate = gate;
    this.repos.updateRun(state.runId, { gateOutcome: gate.outcome, gateReasons: gate.reasons });
    this.repos.audit(state.runId, 'GATE_DECIDED', 'system:policy-gate', { ...gate, mode: run.autonomyMode });

    if (gate.outcome === 'AUTO_EXECUTED') {
      this.repos.transaction(() => {
        this.executor.execute(state.runId, caseId, recommendation.decision, SYSTEM_ACTOR);
        this.repos.updateRun(state.runId, { status: 'COMPLETED', currentStep: 'COMPLETED', ended: true });
      });
    } else {
      this.repos.updateRun(state.runId, { status: 'AWAITING_HUMAN', currentStep: 'AWAITING_HUMAN' });
    }
  }

  /** A human commits (or overrides) the AI recommendation. Only valid while the run awaits a human. */
  decide(runId: string, reviewer: string, decision: Decision, comment: string | null): void {
    const run = this.repos.getRun(runId);
    if (!run) throw new NotFoundError('Run not found');
    const recommendation = this.repos.getRecommendation(runId);
    if (!recommendation) throw new RunStateError('Run has no recommendation to decide on');

    this.repos.transaction(() => {
      // Compare-and-set: two concurrent decisions cannot both succeed.
      if (!this.repos.transitionRun(runId, 'AWAITING_HUMAN', 'COMPLETED', true)) {
        throw new RunStateError('Run is not awaiting a human decision (status: ' + (this.repos.getRun(runId)?.status ?? 'unknown') + ')');
      }
      const overrodeAi = decision !== recommendation.decision;
      this.repos.insertHumanDecision({
        runId,
        reviewer,
        decision,
        comment,
        overrodeAi,
        decidedAt: this.now().toISOString(),
      });
      this.repos.audit(runId, 'HUMAN_DECISION', reviewer, { decision, aiDecision: recommendation.decision, overrodeAi, comment });
      this.executor.execute(runId, run.caseId, decision, reviewer);
    });
  }
}

export type { RunRecord };
