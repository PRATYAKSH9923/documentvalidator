import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

export const CustomerType = z.enum(['INDIVIDUAL', 'BUSINESS']);
export type CustomerType = z.infer<typeof CustomerType>;

export const DocumentType = z.enum([
  'PASSPORT',
  'NATIONAL_ID',
  'PROOF_OF_ADDRESS',
  'PROOF_OF_INCOME',
  'COMPANY_REGISTRATION',
  'BENEFICIAL_OWNERSHIP',
]);
export type DocumentType = z.infer<typeof DocumentType>;

export const CaseDocument = z.object({
  type: DocumentType,
  provided: z.boolean(),
  issuedDate: isoDate.optional(),
  expiryDate: isoDate.optional(),
  extractedName: z.string().optional(),
  extractedAddress: z.string().optional(),
});
export type CaseDocument = z.infer<typeof CaseDocument>;

export const OnboardingCase = z.object({
  reference: z.string().min(1),
  scenario: z.string().optional(),
  customerProfile: z.object({
    fullName: z.string().min(1),
    dateOfBirth: isoDate,
    nationality: z.string().length(2),
    customerType: CustomerType,
  }),
  identity: z.object({
    documentType: z.enum(['PASSPORT', 'NATIONAL_ID']),
    documentNumber: z.string().min(1),
    nameOnDocument: z.string().min(1),
    dobOnDocument: isoDate,
    expiryDate: isoDate,
    issuingCountry: z.string().length(2),
  }),
  address: z.object({
    line1: z.string().min(1),
    city: z.string().min(1),
    postcode: z.string().min(1),
    country: z.string().length(2),
    residencySinceYear: z.number().int(),
  }),
  employment: z.object({
    status: z.enum(['EMPLOYED', 'SELF_EMPLOYED', 'RETIRED', 'STUDENT', 'UNEMPLOYED']),
    employerName: z.string().optional(),
    companyName: z.string().optional(),
    occupation: z.string(),
    annualIncome: z.number().nonnegative(),
    sourceOfFunds: z.string(),
  }),
  documents: z.array(CaseDocument),
  riskIndicators: z.object({
    pepFlag: z.boolean(),
    sanctionsHit: z.boolean(),
    adverseMedia: z.boolean(),
    highRiskCountry: z.boolean(),
    expectedMonthlyVolume: z.number().nonnegative(),
    cashIntensive: z.boolean(),
  }),
});
export type OnboardingCase = z.infer<typeof OnboardingCase>;

export const OnboardingStatus = z.enum(['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED']);
export type OnboardingStatus = z.infer<typeof OnboardingStatus>;
