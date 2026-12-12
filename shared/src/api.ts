import { z } from 'zod';
import type { OnboardingCase, OnboardingStatus } from './case.js';
import type { AgentName, AnyAgentOutput, Decision, RecommendationOutput } from './contracts.js';
import { AutonomyMode, SimulatedFailure } from './workflow.js';
import type { GateOutcome, RunStatus } from './workflow.js';

// ---- requests (validated at runtime on both sides) ----

export const LoginRequest = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(200) });
export type LoginRequest = z.infer<typeof LoginRequest>;

export const StartRunRequest = z.object({
  autonomyMode: AutonomyMode,
  simulateFailure: SimulatedFailure.optional(),
});
export type StartRunRequest = z.infer<typeof StartRunRequest>;

export const DecisionRequest = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REFER']),
  comment: z.string().max(2000).optional(),
});
export type DecisionRequest = z.infer<typeof DecisionRequest>;

export const UploadPurpose = z.enum(['CASE_JSON', 'SUPPORTING_DOCUMENT']);
export type UploadPurpose = z.infer<typeof UploadPurpose>;

export const InitUploadRequest = z.object({
  fileName: z.string().min(1).max(200),
  totalSize: z.number().int().positive(),
  totalChunks: z.number().int().positive(),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/, 'Expected a hex SHA-256'),
  purpose: UploadPurpose,
  caseId: z.string().uuid().optional(),
});
export type InitUploadRequest = z.infer<typeof InitUploadRequest>;

// ---- responses ----

export type Role = 'ANALYST' | 'REVIEWER';

export interface AuthUserDto {
  id: string;
  username: string;
  roles: Role[];
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: AuthUserDto;
}

export interface MeResponse {
  user: AuthUserDto;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export interface RunSummaryDto {
  id: string;
  caseId: string;
  autonomyMode: z.infer<typeof AutonomyMode>;
  status: RunStatus;
  currentStep: string;
  gateOutcome: GateOutcome | null;
  gateReasons: string[];
  startedBy: string;
  startedAt: string;
  endedAt: string | null;
}

export interface CaseListItem {
  id: string;
  reference: string;
  scenario: string | null;
  customerName: string;
  customerType: 'INDIVIDUAL' | 'BUSINESS';
  onboardingStatus: OnboardingStatus;
  latestRun: RunSummaryDto | null;
}

export interface CaseListResponse {
  cases: CaseListItem[];
}

export interface CaseFileDto {
  id: string;
  caseId: string;
  fileName: string;
  size: number;
  sha256: string;
  uploadedBy: string;
}

export interface CaseDetailResponse {
  case: OnboardingCase & { id: string; onboardingStatus: OnboardingStatus };
  files: CaseFileDto[];
}

export interface CreateCaseResponse {
  id: string;
  reference: string;
}

export interface CaseRunsResponse {
  runs: RunSummaryDto[];
}

export interface StartRunAccepted {
  runId: string;
}

export type ExecutionStatus = 'OK' | 'ERROR' | 'TIMEOUT' | 'INVALID_OUTPUT' | 'INVALID_INPUT';

export interface ExecutionDto {
  id: number;
  runId: string;
  stage: string;
  agent: AgentName;
  attempt: number;
  status: ExecutionStatus;
  input: unknown;
  output: AnyAgentOutput | null;
  error: string | null;
  startedAt: string;
  durationMs: number;
}

export interface AgentSummaryDto {
  agent: AgentName;
  state: 'OK' | 'FAILED' | 'NOT_RUN';
  attempts: number;
  output: AnyAgentOutput | null;
  error: string | null;
}

export interface RecommendationDto {
  runId: string;
  decision: Decision;
  confidence: number;
  rationale: RecommendationOutput['rationale'];
  proposedAction: string;
}

export interface HumanDecisionDto {
  runId: string;
  reviewer: string;
  decision: Decision;
  comment: string | null;
  overrodeAi: boolean;
  decidedAt: string;
}

export interface ActionDto {
  id: number;
  runId: string;
  caseId: string;
  action: string;
  actor: string;
  executedAt: string;
}

export interface RunDetailResponse {
  run: RunSummaryDto;
  case: { id: string; reference: string; onboardingStatus: OnboardingStatus } | null;
  trace: ExecutionDto[];
  agents: AgentSummaryDto[];
  recommendation: RecommendationDto | null;
  gate: { outcome: GateOutcome; reasons: string[] } | null;
  humanDecision: HumanDecisionDto | null;
  action: ActionDto | null;
}

export interface AuditEventDto {
  id: number;
  runId: string | null;
  type: string;
  actor: string;
  detail: unknown;
  createdAt: string;
}

export interface AuditResponse {
  events: AuditEventDto[];
}

export interface UploadConfigResponse {
  chunkSize: number;
  maxBytes: number;
}

export interface InitUploadResponse {
  uploadId: string;
  chunkSize: number;
}

export interface UploadStatusResponse {
  status: 'IN_PROGRESS' | 'ASSEMBLING' | 'COMPLETED' | 'EXPIRED';
  receivedChunks: number[];
  totalChunks: number;
}

export type CompleteUploadResponse =
  | { purpose: 'CASE_JSON'; caseIds: string[]; references: string[] }
  | { purpose: 'SUPPORTING_DOCUMENT'; fileId: string };
