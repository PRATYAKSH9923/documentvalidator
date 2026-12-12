import { Router } from 'express';
import { z } from 'zod';
import { actorOf, requireAuth, requireRole } from '../auth/middleware.js';
import type { TokenStore } from '../auth/tokenStore.js';
import type { ExecutionRecord, Repositories } from '../db/repositories.js';
import { AgentName, Decision } from '../domain/contracts.js';
import { NotFoundError } from '../orchestrator/errors.js';
import type { Supervisor } from '../orchestrator/supervisor.js';

const DecisionBody = z.object({
  decision: Decision,
  comment: z.string().max(2000).optional(),
});

const AGENT_ORDER = AgentName.options;

/** Final state of one agent: its last attempt, or FAILED if no attempt produced a valid output. */
function summariseAgent(agent: string, executions: ExecutionRecord[]) {
  const attempts = executions.filter((e) => e.agent === agent);
  const last = attempts[attempts.length - 1];
  if (!last) return { agent, state: 'NOT_RUN' as const, attempts: 0, output: null, error: null };
  const ok = last.status === 'OK';
  return {
    agent,
    state: ok ? ('OK' as const) : ('FAILED' as const),
    attempts: attempts.length,
    output: ok ? last.output : null,
    error: ok ? null : last.error,
  };
}

export function runsRouter(repos: Repositories, supervisor: Supervisor, tokens: TokenStore): Router {
  const router = Router();
  router.use(requireAuth(tokens));

  router.get('/runs/:id', (req, res) => {
    const run = repos.getRun(String(req.params['id']));
    if (!run) throw new NotFoundError('Run not found');
    const caseRecord = repos.getCase(run.caseId);
    const trace = repos.listExecutions(run.id);
    res.json({
      run,
      case: caseRecord ? { id: caseRecord.id, reference: caseRecord.reference, onboardingStatus: caseRecord.onboardingStatus } : null,
      trace,
      agents: AGENT_ORDER.map((a) => summariseAgent(a, trace)),
      recommendation: repos.getRecommendation(run.id) ?? null,
      gate: run.gateOutcome ? { outcome: run.gateOutcome, reasons: run.gateReasons } : null,
      humanDecision: repos.getHumanDecision(run.id) ?? null,
      action: repos.getActionForRun(run.id) ?? null,
    });
  });

  router.post('/runs/:id/decision', requireRole('REVIEWER'), (req, res) => {
    const body = DecisionBody.parse(req.body);
    // The reviewer identity comes from the token, never from the request body.
    supervisor.decide(String(req.params['id']), actorOf(req).username, body.decision, body.comment ?? null);
    res.status(200).json({ status: 'COMPLETED' });
  });

  router.get('/runs/:id/audit', (req, res) => {
    const runId = String(req.params['id']);
    if (!repos.getRun(runId)) throw new NotFoundError('Run not found');
    res.json({ events: repos.listAudit(runId) });
  });

  return router;
}
