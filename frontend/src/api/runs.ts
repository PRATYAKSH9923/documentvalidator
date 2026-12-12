import type { AuditResponse, DecisionRequest, RunDetailResponse, StartRunAccepted, StartRunRequest } from '@dv/shared';
import { request } from './client';

/** wait=true while agents are mocked: the response arrives when the run has finished. */
export const startRun = (caseId: string, body: StartRunRequest): Promise<StartRunAccepted> =>
  request<StartRunAccepted>(`/api/cases/${caseId}/runs`, { method: 'POST', json: body, query: { wait: 'true' } });
export const getRun = (id: string): Promise<RunDetailResponse> => request<RunDetailResponse>(`/api/runs/${id}`);
export const getRunAudit = (id: string): Promise<AuditResponse> => request<AuditResponse>(`/api/runs/${id}/audit`);
export const submitDecision = (id: string, body: DecisionRequest): Promise<{ status: string }> =>
  request<{ status: string }>(`/api/runs/${id}/decision`, { method: 'POST', json: body });
