import { z } from 'zod';
import { CaseDocument, OnboardingCase } from '../domain/case.js';
import { IdentityConsistencyOutput, type Finding } from '../domain/contracts.js';
import { asRecord, failureBase, type Agent } from './agent.js';
import { addressToString, compareNames, normalise } from './tools.js';

export const IdentityConsistencyInput = z.object({
  profile: OnboardingCase.shape.customerProfile.pick({ fullName: true, dateOfBirth: true }),
  identity: OnboardingCase.shape.identity,
  address: OnboardingCase.shape.address,
  documents: z.array(CaseDocument),
});
export type IdentityConsistencyInput = z.infer<typeof IdentityConsistencyInput>;

type Mismatch = IdentityConsistencyOutput['mismatches'][number];

export const identityConsistencyAgent: Agent<IdentityConsistencyInput, IdentityConsistencyOutput> = {
  name: 'IDENTITY_CONSISTENCY',
  goal: 'Check that name, date of birth and address agree across the profile, the ID document and supporting documents.',
  role: 'Identity verification analyst. Flags inconsistencies; never decides the outcome.',
  inputSchema: IdentityConsistencyInput,
  outputSchema: IdentityConsistencyOutput,

  selectInput: (state) =>
    IdentityConsistencyInput.parse({
      profile: { fullName: state.case.customerProfile.fullName, dateOfBirth: state.case.customerProfile.dateOfBirth },
      identity: state.case.identity,
      address: state.case.address,
      documents: state.case.documents,
    }),

  async run(input, ctx) {
    // Tool: normalised field comparison.
    const mismatches: Mismatch[] = [];
    const findings: Finding[] = [];
    const provided = input.documents.filter((d) => d.provided);

    // Name: compare every source against the profile name.
    const nameSources: Array<[string, string]> = [
      ['identity.nameOnDocument', input.identity.nameOnDocument],
      ...provided.flatMap((d): Array<[string, string]> => (d.extractedName ? [[d.type + '.extractedName', d.extractedName]] : [])),
    ];
    const differing = nameSources.filter(([, value]) => compareNames(input.profile.fullName, value) !== 'SAME');
    if (differing.length > 0) {
      const hardMismatch = differing.some(([, value]) => compareNames(input.profile.fullName, value) === 'DIFFERENT');
      mismatches.push({
        field: 'NAME',
        sources: ['profile.fullName', ...differing.map(([source]) => source)],
        values: [input.profile.fullName, ...differing.map(([, value]) => value)],
      });
      findings.push({
        code: hardMismatch ? 'IDENTITY_NAME_MISMATCH' : 'IDENTITY_NAME_VARIANT',
        severity: hardMismatch ? 'HIGH' : 'MEDIUM',
        message: hardMismatch ? 'Name differs materially between profile and documents' : 'Name differs slightly between profile and documents',
        evidence: [input.profile.fullName, ...differing.map(([source, value]) => source + '=' + value)],
      });
    }

    // Date of birth: profile vs ID document.
    if (input.profile.dateOfBirth !== input.identity.dobOnDocument) {
      mismatches.push({
        field: 'DATE_OF_BIRTH',
        sources: ['profile.dateOfBirth', 'identity.dobOnDocument'],
        values: [input.profile.dateOfBirth, input.identity.dobOnDocument],
      });
      findings.push({
        code: 'IDENTITY_DOB_MISMATCH',
        severity: 'HIGH',
        message: 'Date of birth differs between profile and ID document',
        evidence: ['profile=' + input.profile.dateOfBirth, 'document=' + input.identity.dobOnDocument],
      });
    }

    // Address: profile vs any document that carries an address.
    const profileAddress = addressToString(input.address);
    const addressDocs = provided.filter((d) => d.extractedAddress && normalise(d.extractedAddress) !== normalise(profileAddress));
    if (addressDocs.length > 0) {
      mismatches.push({
        field: 'ADDRESS',
        sources: ['profile.address', ...addressDocs.map((d) => d.type + '.extractedAddress')],
        values: [profileAddress, ...addressDocs.map((d) => d.extractedAddress ?? '')],
      });
      findings.push({
        code: 'IDENTITY_ADDRESS_MISMATCH',
        severity: 'MEDIUM',
        message: 'Address on a document differs from the profile address',
        evidence: [profileAddress, ...addressDocs.map((d) => d.type + '=' + (d.extractedAddress ?? ''))],
      });
    }

    if (findings.length === 0) {
      findings.push({
        code: 'IDENTITY_CONSISTENT',
        severity: 'INFO',
        message: 'Name, date of birth and address agree across all sources',
        evidence: [],
      });
    }

    const judgement = await ctx.llm.complete({
      agent: 'IDENTITY_CONSISTENCY',
      task: 'Summarise the identity consistency check and state your confidence.',
      evidence: { subject: 'Identity consistency', findings },
      signal: ctx.signal,
      simulate: ctx.simulate,
    });

    return {
      agent: 'IDENTITY_CONSISTENCY',
      status: 'OK',
      findings,
      mismatches,
      isConsistent: mismatches.length === 0,
      ...asRecord(judgement),
    };
  },

  fallback: (reason) => ({
    agent: 'IDENTITY_CONSISTENCY',
    ...failureBase('IDENTITY_CONSISTENCY', reason),
    mismatches: [],
    isConsistent: false,
  }),
};
