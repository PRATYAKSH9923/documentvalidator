import { z } from 'zod';
import { CaseDocument, CustomerType } from '../domain/case.js';
import { DocumentCompletenessOutput, type Finding } from '../domain/contracts.js';
import { asRecord, failureBase, type Agent } from './agent.js';
import { findExpired, findMissing, requiredDocumentsFor } from './tools.js';

export const DocumentCompletenessInput = z.object({
  customerType: CustomerType,
  identityDocumentType: z.enum(['PASSPORT', 'NATIONAL_ID']),
  documents: z.array(CaseDocument),
});
export type DocumentCompletenessInput = z.infer<typeof DocumentCompletenessInput>;

export const documentCompletenessAgent: Agent<DocumentCompletenessInput, DocumentCompletenessOutput> = {
  name: 'DOCUMENT_COMPLETENESS',
  goal: 'Determine whether every document required for this customer type is present and in date.',
  role: 'Onboarding document checker. Reports gaps; never decides the outcome.',
  inputSchema: DocumentCompletenessInput,
  outputSchema: DocumentCompletenessOutput,

  selectInput: (state) =>
    DocumentCompletenessInput.parse({
      customerType: state.case.customerProfile.customerType,
      identityDocumentType: state.case.identity.documentType,
      documents: state.case.documents,
    }),

  async run(input, ctx) {
    // Tools: required-document matrix and expiry check.
    const requiredDocuments = requiredDocumentsFor(input.customerType, input.identityDocumentType);
    const missingDocuments = findMissing(requiredDocuments, input.documents);
    const expiredDocuments = findExpired(input.documents, ctx.now);

    const findings: Finding[] = [
      ...missingDocuments.map((type): Finding => ({
        code: 'DOC_MISSING_' + type,
        severity: type === input.identityDocumentType ? 'HIGH' : 'MEDIUM',
        message: 'Required document missing: ' + type,
        evidence: ['required=' + requiredDocuments.join(','), 'provided=' + input.documents.filter((d) => d.provided).map((d) => d.type).join(',')],
      })),
      ...expiredDocuments.map((type): Finding => ({
        code: 'DOC_EXPIRED_' + type,
        severity: 'HIGH',
        message: 'Document expired or out of date: ' + type,
        evidence: input.documents.filter((d) => d.type === type).map((d) => 'issued=' + (d.issuedDate ?? 'n/a') + ' expires=' + (d.expiryDate ?? 'n/a')),
      })),
    ];
    if (findings.length === 0) {
      findings.push({ code: 'DOCS_COMPLETE', severity: 'INFO', message: 'All required documents are present and in date', evidence: requiredDocuments });
    }

    const judgement = await ctx.llm.complete({
      agent: 'DOCUMENT_COMPLETENESS',
      task: 'Summarise the document completeness check and state your confidence.',
      evidence: { subject: 'Document completeness', findings },
      signal: ctx.signal,
      simulate: ctx.simulate,
    });

    return {
      agent: 'DOCUMENT_COMPLETENESS',
      status: 'OK',
      findings,
      requiredDocuments,
      missingDocuments,
      expiredDocuments,
      isComplete: missingDocuments.length === 0 && expiredDocuments.length === 0,
      ...asRecord(judgement),
    };
  },

  fallback: (reason) => ({
    agent: 'DOCUMENT_COMPLETENESS',
    ...failureBase('DOCUMENT_COMPLETENESS', reason),
    requiredDocuments: [],
    missingDocuments: [],
    expiredDocuments: [],
    isComplete: false,
  }),
};
