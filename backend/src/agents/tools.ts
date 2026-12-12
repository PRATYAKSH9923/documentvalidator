import type { CaseDocument, CustomerType, DocumentType, OnboardingCase } from '../domain/case.js';
import type { Finding, Severity } from '../domain/contracts.js';

/**
 * Deterministic "tools": pure rule checks that gather evidence for the agents.
 * The model reasons over this evidence; it never replaces it.
 */

const DAY_MS = 86_400_000;
export const PROOF_OF_ADDRESS_MAX_AGE_DAYS = 90;

// ---------- document completeness ----------

export function requiredDocumentsFor(
  customerType: CustomerType,
  identityDocumentType: 'PASSPORT' | 'NATIONAL_ID',
): DocumentType[] {
  return customerType === 'INDIVIDUAL'
    ? [identityDocumentType, 'PROOF_OF_ADDRESS', 'PROOF_OF_INCOME']
    : [identityDocumentType, 'PROOF_OF_ADDRESS', 'COMPANY_REGISTRATION', 'BENEFICIAL_OWNERSHIP'];
}

export function findMissing(required: DocumentType[], documents: CaseDocument[]): DocumentType[] {
  return required.filter((type) => !documents.some((d) => d.type === type && d.provided));
}

export function findExpired(documents: CaseDocument[], now: Date): DocumentType[] {
  const expired: DocumentType[] = [];
  for (const d of documents) {
    if (!d.provided) continue;
    if (d.expiryDate && new Date(d.expiryDate).getTime() < now.getTime()) {
      expired.push(d.type);
    } else if (
      d.type === 'PROOF_OF_ADDRESS' &&
      d.issuedDate &&
      (now.getTime() - new Date(d.issuedDate).getTime()) / DAY_MS > PROOF_OF_ADDRESS_MAX_AGE_DAYS
    ) {
      expired.push(d.type);
    }
  }
  return expired;
}

// ---------- identity consistency ----------

export function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type NameRelation = 'SAME' | 'VARIANT' | 'DIFFERENT';

/** SAME after normalisation; VARIANT when the surname matches and one first name abbreviates the other. */
export function compareNames(a: string, b: string): NameRelation {
  const na = normalise(a);
  const nb = normalise(b);
  if (na === nb) return 'SAME';
  const ta = na.split(' ');
  const tb = nb.split(' ');
  const firstA = ta[0] ?? '';
  const firstB = tb[0] ?? '';
  const sameSurname = ta[ta.length - 1] === tb[tb.length - 1];
  const prefixRelated = firstA.startsWith(firstB) || firstB.startsWith(firstA);
  return sameSurname && prefixRelated && ta.length > 1 && tb.length > 1 ? 'VARIANT' : 'DIFFERENT';
}

export function addressToString(a: OnboardingCase['address']): string {
  return a.line1 + ', ' + a.city + ', ' + a.postcode;
}

// ---------- risk scoring ----------

export interface RiskRule {
  code: string;
  weight: number;
  severity: Severity;
  message: string;
  applies: (c: RiskInput) => boolean;
}

export interface RiskInput {
  nationality: string;
  employment: { status: string; annualIncome: number; sourceOfFunds: string };
  riskIndicators: OnboardingCase['riskIndicators'];
}

export const RISK_RULES: RiskRule[] = [
  { code: 'RISK_SANCTIONS_HIT', weight: 100, severity: 'CRITICAL', message: 'Customer matches a sanctions list entry', applies: (c) => c.riskIndicators.sanctionsHit },
  { code: 'RISK_PEP', weight: 30, severity: 'HIGH', message: 'Customer is a politically exposed person', applies: (c) => c.riskIndicators.pepFlag },
  { code: 'RISK_HIGH_RISK_COUNTRY', weight: 25, severity: 'MEDIUM', message: 'Customer is linked to a high-risk country', applies: (c) => c.riskIndicators.highRiskCountry },
  { code: 'RISK_ADVERSE_MEDIA', weight: 20, severity: 'MEDIUM', message: 'Adverse media found for the customer', applies: (c) => c.riskIndicators.adverseMedia },
  { code: 'RISK_CASH_INTENSIVE', weight: 10, severity: 'MEDIUM', message: 'Customer operates a cash-intensive business', applies: (c) => c.riskIndicators.cashIntensive },
  {
    code: 'RISK_VOLUME_ELEVATED',
    weight: 5,
    severity: 'LOW',
    message: 'Expected monthly volume is elevated (over 20,000)',
    applies: (c) => c.riskIndicators.expectedMonthlyVolume > 20_000,
  },
  {
    code: 'RISK_VOLUME_VS_INCOME',
    weight: 10,
    severity: 'MEDIUM',
    message: 'Expected annual volume exceeds three times declared income',
    applies: (c) => c.riskIndicators.expectedMonthlyVolume * 12 > c.employment.annualIncome * 3,
  },
];

export function levelForScore(score: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (score >= 60) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

// ---------- shared ----------

const SEVERITY_ORDER: Severity[] = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s);
}

export function worstSeverity(findings: Finding[]): Severity {
  return findings.reduce<Severity>((worst, f) => (severityRank(f.severity) > severityRank(worst) ? f.severity : worst), 'INFO');
}
