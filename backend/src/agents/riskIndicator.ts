import { z } from 'zod';
import { OnboardingCase } from '../domain/case.js';
import { RiskAssessmentOutput, type Finding } from '../domain/contracts.js';
import { asRecord, failureBase, type Agent } from './agent.js';
import { levelForScore, RISK_RULES } from './tools.js';

export const RiskIndicatorInput = z.object({
  nationality: z.string(),
  employment: OnboardingCase.shape.employment.pick({ status: true, annualIncome: true, sourceOfFunds: true }),
  riskIndicators: OnboardingCase.shape.riskIndicators,
});
export type RiskIndicatorInput = z.infer<typeof RiskIndicatorInput>;

export const riskIndicatorAgent: Agent<RiskIndicatorInput, RiskAssessmentOutput> = {
  name: 'RISK_INDICATOR',
  goal: 'Score financial-crime risk from the case risk indicators and declared activity.',
  role: 'Financial-crime risk analyst. Scores and explains risk; never decides the outcome.',
  inputSchema: RiskIndicatorInput,
  outputSchema: RiskAssessmentOutput,

  selectInput: (state) =>
    RiskIndicatorInput.parse({
      nationality: state.case.customerProfile.nationality,
      employment: {
        status: state.case.employment.status,
        annualIncome: state.case.employment.annualIncome,
        sourceOfFunds: state.case.employment.sourceOfFunds,
      },
      riskIndicators: state.case.riskIndicators,
    }),

  async run(input, ctx) {
    // Tool: weighted scoring table.
    const triggered = RISK_RULES.filter((rule) => rule.applies(input));
    const riskScore = Math.min(100, triggered.reduce((sum, rule) => sum + rule.weight, 0));
    const riskLevel = levelForScore(riskScore);

    const findings: Finding[] = triggered.map((rule) => ({
      code: rule.code,
      severity: rule.severity,
      message: rule.message,
      evidence: ['weight=' + rule.weight],
    }));
    findings.push({
      code: 'RISK_SCORE',
      severity: 'INFO',
      message: 'Risk score ' + riskScore + ' (' + riskLevel + ')',
      evidence: triggered.map((rule) => rule.code),
    });

    const judgement = await ctx.llm.complete({
      agent: 'RISK_INDICATOR',
      task: 'Summarise the risk assessment and state your confidence.',
      evidence: { subject: 'Risk assessment', findings },
      signal: ctx.signal,
      simulate: ctx.simulate,
    });

    return {
      agent: 'RISK_INDICATOR',
      status: 'OK',
      findings,
      riskScore,
      riskLevel,
      triggeredIndicators: triggered.map((rule) => rule.code),
      ...asRecord(judgement),
    };
  },

  fallback: (reason) => ({
    agent: 'RISK_INDICATOR',
    ...failureBase('RISK_INDICATOR', reason),
    riskScore: 0,
    riskLevel: 'HIGH',
    triggeredIndicators: [],
  }),
};
