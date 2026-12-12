import type { Agent } from '../agents/agent.js';
import type { AgentResult } from '../domain/contracts.js';
import type { SimulatedFailure, WorkflowState } from '../domain/workflow.js';
import type { ExecutionStatus, Repositories } from '../db/repositories.js';
import type { LlmClient } from '../llm/llmClient.js';

export interface RunAgentSettings {
  maxAttempts: number;
  timeoutMs: number;
  backoffMs: number;
}

export interface RunAgentDeps {
  repos: Repositories;
  llm: LlmClient;
  now: () => Date;
  settings: RunAgentSettings;
}

export interface RunAgentOutcome<O> {
  result: O;
  ok: boolean;
  attempts: number;
}

class TimeoutError extends Error {}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * The single wrapper every agent goes through:
 * validate input, run with a timeout, validate output, retry with backoff,
 * and after the last attempt return a typed FAILED fallback instead of throwing.
 * Every attempt is persisted to the execution trace.
 */
export async function runAgent<I, O extends AgentResult>(
  agent: Agent<I, O>,
  state: WorkflowState,
  stage: string,
  deps: RunAgentDeps,
  simulate?: SimulatedFailure,
): Promise<RunAgentOutcome<O>> {
  const { repos, settings } = deps;
  const record = (
    attempt: number,
    status: ExecutionStatus,
    input: unknown,
    output: unknown,
    error: string | null,
    startedAt: Date,
  ): void =>
    repos.insertExecution({
      runId: state.runId,
      stage,
      agent: agent.name,
      attempt,
      status,
      input,
      output,
      error,
      startedAt: startedAt.toISOString(),
      durationMs: Date.now() - startedAt.getTime(),
    });

  // 1. Validate input. Bad input is deterministic, so retrying cannot help.
  let input: I;
  const inputStart = deps.now();
  try {
    const parsed = agent.inputSchema.safeParse(agent.selectInput(state));
    if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '));
    input = parsed.data;
  } catch (e) {
    const reason = 'invalid input: ' + describeError(e);
    record(1, 'INVALID_INPUT', null, null, reason, inputStart);
    return { result: agent.fallback(reason), ok: false, attempts: 1 };
  }

  // 2. Attempt loop.
  let lastError = 'unknown error';
  for (let attempt = 1; attempt <= settings.maxAttempts; attempt += 1) {
    const startedAt = deps.now();
    const controller = new AbortController();
    const timer = { id: undefined as NodeJS.Timeout | undefined };
    const simulated = simulate && simulate.agent === agent.name && attempt <= simulate.failAttempts ? simulate.mode : undefined;

    let raw: unknown;
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer.id = setTimeout(() => {
          controller.abort();
          reject(new TimeoutError('timed out after ' + settings.timeoutMs + 'ms'));
        }, settings.timeoutMs);
      });
      raw = await Promise.race([
        agent.run(input, { runId: state.runId, attempt, llm: deps.llm, now: deps.now(), signal: controller.signal, simulate: simulated }),
        timeout,
      ]);
    } catch (e) {
      lastError = describeError(e);
      record(attempt, e instanceof TimeoutError ? 'TIMEOUT' : 'ERROR', input, null, lastError, startedAt);
      if (attempt < settings.maxAttempts) await sleep(settings.backoffMs * 2 ** (attempt - 1));
      continue;
    } finally {
      clearTimeout(timer.id);
    }

    // 3. Never trust agent output: validate against the contract.
    const parsed = agent.outputSchema.safeParse(raw);
    if (parsed.success) {
      record(attempt, 'OK', input, parsed.data, null, startedAt);
      return { result: parsed.data, ok: true, attempts: attempt };
    }
    lastError = 'invalid output: ' + parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; ');
    record(attempt, 'INVALID_OUTPUT', input, raw, lastError, startedAt);
    if (attempt < settings.maxAttempts) await sleep(settings.backoffMs * 2 ** (attempt - 1));
  }

  return { result: agent.fallback(lastError), ok: false, attempts: settings.maxAttempts };
}
