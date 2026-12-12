import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DecisionRequest, OnboardingCase, RunDetailResponse, StartRunRequest } from '@dv/shared';
import { isTerminal } from '../lib/runStatus';
import { createCase, getCase, listCaseRuns, listCases } from './cases';
import { getRun, getRunAudit, startRun, submitDecision } from './runs';

const POLL_MS = Number(import.meta.env.VITE_RUN_POLL_MS ?? '0') || 0;

export const keys = {
  cases: ['cases'] as const,
  case: (id: string) => ['case', id] as const,
  caseRuns: (id: string) => ['case', id, 'runs'] as const,
  run: (id: string) => ['run', id] as const,
  audit: (id: string) => ['run', id, 'audit'] as const,
};

export const useCases = () => useQuery({ queryKey: keys.cases, queryFn: listCases });
export const useCase = (id: string) => useQuery({ queryKey: keys.case(id), queryFn: () => getCase(id) });
export const useCaseRuns = (id: string) => useQuery({ queryKey: keys.caseRuns(id), queryFn: () => listCaseRuns(id) });

/** Polls only when VITE_RUN_POLL_MS is set, and stops once the run reaches a terminal state. */
export const useRun = (id: string) =>
  useQuery({
    queryKey: keys.run(id),
    queryFn: () => getRun(id),
    refetchInterval: (query) => {
      const data: RunDetailResponse | undefined = query.state.data;
      if (POLL_MS === 0 || !data || isTerminal(data.run.status)) return false;
      return POLL_MS;
    },
  });

export const useRunAudit = (id: string, enabled: boolean) => useQuery({ queryKey: keys.audit(id), queryFn: () => getRunAudit(id), enabled });

export function useCreateCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OnboardingCase) => createCase(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.cases }),
  });
}

export function useStartRun(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: StartRunRequest) => {
      const { runId } = await startRun(caseId, body);
      // The run has finished (wait=true); prime the cache so the run page renders at once.
      const detail = await getRun(runId);
      qc.setQueryData(keys.run(runId), detail);
      return runId;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.caseRuns(caseId) });
      void qc.invalidateQueries({ queryKey: keys.cases });
    },
  });
}

export function useSubmitDecision(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DecisionRequest) => submitDecision(runId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.run(runId) });
      void qc.invalidateQueries({ queryKey: keys.audit(runId) });
      void qc.invalidateQueries({ queryKey: keys.cases });
    },
  });
}
