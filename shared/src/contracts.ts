import { z } from 'zod';
import { CustomerType, DocumentType } from './case.js';

export const AgentName = z.enum([
  'DOCUMENT_COMPLETENESS',
  'IDENTITY_CONSISTENCY',
  'RISK_INDICATOR',
  'RECOMMENDATION',
]);
export type AgentName = z.infer<typeof AgentName>;

export const Severity = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type Severity = z.infer<typeof Severity>;

export const Finding = z.object({
  code: z.string().min(1),
  severity: Severity,
  message: z.string().min(1),
  evidence: z.array(z.string()),
});
export type Finding = z.infer<typeof Finding>;

export const AgentStatus = z.enum(['OK', 'DEGRADED', 'FAILED']);
export type AgentStatus = z.infer<typeof AgentStatus>;

const resultBase = {
  status: AgentStatus,
  findings: z.array(Finding),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
};

/** Shape shared by every agent output. */
export interface AgentResult {
  agent: AgentName;
  status: AgentStatus;
  findings: Finding[];
  confidence: number;
  summary: string;
}

export const DocumentCompletenessOutput = z.object({
  agent: z.literal('DOCUMENT_COMPLETENESS'),
  ...resultBase,
  requiredDocuments: z.array(DocumentType),
  missingDocuments: z.array(DocumentType),
  expiredDocuments: z.array(DocumentType),
  isComplete: z.boolean(),
});
export type DocumentCompletenessOutput = z.infer<typeof DocumentCompletenessOutput>;

export const IdentityConsistencyOutput = z.object({
  agent: z.literal('IDENTITY_CONSISTENCY'),
  ...resultBase,
  mismatches: z.array(
    z.object({
      field: z.enum(['NAME', 'DATE_OF_BIRTH', 'ADDRESS']),
      sources: z.array(z.string()),
      values: z.array(z.string()),
    }),
  ),
  isConsistent: z.boolean(),
});
export type IdentityConsistencyOutput = z.infer<typeof IdentityConsistencyOutput>;

export const RiskLevel = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const RiskAssessmentOutput = z.object({
  agent: z.literal('RISK_INDICATOR'),
  ...resultBase,
  riskScore: z.number().min(0).max(100),
  riskLevel: RiskLevel,
  triggeredIndicators: z.array(z.string()),
});
export type RiskAssessmentOutput = z.infer<typeof RiskAssessmentOutput>;

export const Decision = z.enum(['APPROVE', 'REJECT', 'REFER']);
export type Decision = z.infer<typeof Decision>;

export const RecommendationOutput = z.object({
  agent: z.literal('RECOMMENDATION'),
  ...resultBase,
  decision: Decision,
  rationale: z.array(
    z.object({
      statement: z.string().min(1),
      citedFindingCodes: z.array(z.string()),
    }),
  ),
  proposedAction: z.string().min(1),
});
export type RecommendationOutput = z.infer<typeof RecommendationOutput>;

export const AnalysisOutput = z.discriminatedUnion('agent', [
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RiskAssessmentOutput,
]);
export type AnalysisOutput = z.infer<typeof AnalysisOutput>;

export const AnyAgentOutput = z.discriminatedUnion('agent', [
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RiskAssessmentOutput,
  RecommendationOutput,
]);
export type AnyAgentOutput = z.infer<typeof AnyAgentOutput>;

export { CustomerType };
