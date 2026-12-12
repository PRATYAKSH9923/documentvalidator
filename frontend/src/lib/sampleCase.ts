import type { OnboardingCase } from '@dv/shared';

/** A clean synthetic case with a unique reference so it can be created repeatedly. */
export function buildSampleCase(): OnboardingCase {
  const reference = `CASE-UI-${Date.now().toString(36).toUpperCase()}`;
  return {
    reference,
    scenario: 'Created from the UI sample data',
    customerProfile: { fullName: 'Jordan Sample Example', dateOfBirth: '1990-03-21', nationality: 'GB', customerType: 'INDIVIDUAL' },
    identity: {
      documentType: 'PASSPORT',
      documentNumber: 'SYN9990001',
      nameOnDocument: 'Jordan Sample Example',
      dobOnDocument: '1990-03-21',
      expiryDate: '2033-05-31',
      issuingCountry: 'GB',
    },
    address: { line1: '12 Sample Road', city: 'Testville', postcode: 'TE2 2ST', country: 'GB', residencySinceYear: 2018 },
    employment: { status: 'EMPLOYED', employerName: 'Synthetic Widgets Ltd', occupation: 'Analyst', annualIncome: 55000, sourceOfFunds: 'Salary' },
    documents: [
      { type: 'PASSPORT', provided: true, issuedDate: '2023-06-01', expiryDate: '2033-05-31', extractedName: 'Jordan Sample Example' },
      { type: 'PROOF_OF_ADDRESS', provided: true, issuedDate: '2026-10-20', extractedName: 'Jordan Sample Example', extractedAddress: '12 Sample Road, Testville, TE2 2ST' },
      { type: 'PROOF_OF_INCOME', provided: true, issuedDate: '2026-11-05', extractedName: 'Jordan Sample Example' },
    ],
    riskIndicators: { pepFlag: false, sanctionsHit: false, adverseMedia: false, highRiskCountry: false, expectedMonthlyVolume: 3000, cashIntensive: false },
  };
}
