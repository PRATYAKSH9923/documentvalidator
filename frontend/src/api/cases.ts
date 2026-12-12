import type { CaseDetailResponse, CaseListResponse, CaseRunsResponse, CreateCaseResponse, OnboardingCase } from '@dv/shared';
import { request } from './client';

export const listCases = (): Promise<CaseListResponse> => request<CaseListResponse>('/api/cases');
export const getCase = (id: string): Promise<CaseDetailResponse> => request<CaseDetailResponse>(`/api/cases/${id}`);
export const listCaseRuns = (id: string): Promise<CaseRunsResponse> => request<CaseRunsResponse>(`/api/cases/${id}/runs`);
export const createCase = (body: OnboardingCase): Promise<CreateCaseResponse> =>
  request<CreateCaseResponse>('/api/cases', { method: 'POST', json: body });
