import { Router } from 'express';
import { actorOf, requireAuth, requireRole } from '../auth/middleware.js';
import type { TokenStore } from '../auth/tokenStore.js';
import type { Repositories } from '../db/repositories.js';
import { OnboardingCase, StartRunRequest } from '@dv/shared';
import { HttpError } from '../middleware/errorHandler.js';
import { NotFoundError } from '../orchestrator/errors.js';
import type { Supervisor } from '../orchestrator/supervisor.js';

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

  // Validates and stores only; no analysis happens at creation.
  router.post('/cases', requireRole('ANALYST'), (req, res) => {
    const parsed = OnboardingCase.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(422, 'INVALID_CASE', 'Case does not match the onboarding case schema', parsed.error.issues);
    }
    if (repos.caseReferenceExists(parsed.data.reference)) {
      throw new HttpError(409, 'DUPLICATE_REFERENCE', 'Case reference already exists');
    }
    const created = repos.insertCase(parsed.data);
    repos.audit(null, 'CASE_CREATED', actorOf(req).username, { caseId: created.id, reference: created.reference });
    res.status(201).json({ id: created.id, reference: created.reference });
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

  // Default: return 202 now and let the client read GET /runs/:id. With ?wait=true, return the finished run id.
  router.post('/cases/:id/runs', requireRole('ANALYST'), (req, res, next) => {
    const body = StartRunRequest.parse(req.body);
    const run = supervisor.startRun(String(req.params['id']), body.autonomyMode, actorOf(req).username);
    const execution = supervisor.execute(run.id, body.simulateFailure);
    if (req.query['wait'] === 'true') {
      execution
        .then(() => res.status(200).json({ runId: run.id }))
        .catch(next);
      return;
    }
    execution.catch((e: unknown) => {
      console.error('Run ' + run.id + ' crashed outside the supervisor guard', e);
    });
    res.status(202).json({ runId: run.id });
  });

  return router;
}
