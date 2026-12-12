import { Router } from 'express';
import { z } from 'zod';
import { actorOf, requireAuth, requireRole } from '../auth/middleware.js';
import type { TokenStore } from '../auth/tokenStore.js';
import type { Repositories } from '../db/repositories.js';
import { AutonomyMode, SimulatedFailure } from '../domain/workflow.js';
import { NotFoundError } from '../orchestrator/errors.js';
import type { Supervisor } from '../orchestrator/supervisor.js';

const StartRunBody = z.object({
  autonomyMode: AutonomyMode,
  simulateFailure: SimulatedFailure.optional(),
});

export function casesRouter(repos: Repositories, supervisor: Supervisor, tokens: TokenStore): Router {
  const router = Router();
  router.use(requireAuth(tokens));

  router.get('/cases', (_req, res) => {
    res.json({
      cases: repos.listCases().map((c) => ({
        id: c.id,
        reference: c.reference,
        scenario: c.payload.scenario ?? null,
        customerName: c.payload.customerProfile.fullName,
        customerType: c.payload.customerProfile.customerType,
        onboardingStatus: c.onboardingStatus,
        latestRun: repos.listRunsForCase(c.id)[0] ?? null,
      })),
    });
  });

  router.get('/cases/:id', (req, res) => {
    const found = repos.getCase(String(req.params['id']));
    if (!found) throw new NotFoundError('Case not found');
    res.json({ case: { id: found.id, onboardingStatus: found.onboardingStatus, ...found.payload }, files: repos.listCaseFiles(found.id) });
  });

  router.get('/cases/:id/runs', (req, res) => {
    const caseId = String(req.params['id']);
    if (!repos.getCase(caseId)) throw new NotFoundError('Case not found');
    res.json({ runs: repos.listRunsForCase(caseId) });
  });

  // The run does not depend on this request: return 202 now, the client polls GET /runs/:id.
  router.post('/cases/:id/runs', requireRole('ANALYST'), (req, res) => {
    const body = StartRunBody.parse(req.body);
    const run = supervisor.startRun(String(req.params['id']), body.autonomyMode, actorOf(req).username);
    supervisor.execute(run.id, body.simulateFailure).catch((e: unknown) => {
      console.error('Run ' + run.id + ' crashed outside the supervisor guard', e);
    });
    res.status(202).json({ runId: run.id });
  });

  return router;
}
