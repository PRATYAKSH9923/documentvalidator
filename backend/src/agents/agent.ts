import type { ZodType } from 'zod';
import type { AgentName, AgentResult, AgentStatus, Finding } from '../domain/contracts.js';
import type { SimulatedFailure, WorkflowState } from '../domain/workflow.js';
import type { LlmClient } from '../llm/llmClient.js';

export interface AgentContext {
  runId: string;
  attempt: number;
  llm: LlmClient;
  now: Date;
  /** Aborted by the orchestrator when the attempt times out. */
  signal: AbortSignal;
  /** Set only when the caller asked to simulate a failure for this attempt. */
  simulate?: SimulatedFailure['mode'];
}

/**
 * An agent has an explicit goal and role, a typed input it selects from the
 * workflow state (and nothing more), a typed output, and a safe fallback.
 * Agents never call each other and never act: they only produce a recommendation-grade result.
 */
export interface Agent<I, O extends AgentResult> {
  readonly name: AgentName;
  readonly goal: string;
  readonly role: string;
  readonly inputSchema: ZodType<I>;
  readonly outputSchema: ZodType<O>;
  /** The agent sees only what it needs. */
  selectInput(state: WorkflowState): I;
  /** Runs tools plus the model. Returns UNVALIDATED output: the orchestrator validates it. */
  run(input: I, ctx: AgentContext): Promise<unknown>;
  /** Typed stand-in the orchestrator uses when every attempt failed. */
  fallback(reason: string): O;
}

export function failureFinding(agent: AgentName, reason: string): Finding {
  return {
    code: 'AGENT_FAILED_' + agent,
    severity: 'HIGH',
    message: 'Agent ' + agent + ' did not produce a valid result: ' + reason,
    evidence: [],
  };
}

export function failureBase(
  agent: AgentName,
  reason: string,
  status: AgentStatus = 'FAILED',
): { status: AgentStatus; findings: Finding[]; confidence: number; summary: string } {
  return {
    status,
    findings: [failureFinding(agent, reason)],
    confidence: 0,
    summary: 'Agent ' + agent + ' could not complete (' + reason + '). Manual review required.',
  };
}

/** Narrow an unvalidated model response to an object so it can be merged; anything else yields nothing. */
export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
