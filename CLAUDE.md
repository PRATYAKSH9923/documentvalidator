# Multi-Agent Onboarding Case Reviewer

Timed (60 min) interview exercise: a full-stack app where specialised AI agents collaborate to review a **synthetic** banking onboarding case and produce a consolidated recommendation. Prioritise a working end-to-end slice over polish.

## Stack (mandatory)

- Frontend: React + TypeScript
- Backend: Node.js + TypeScript
- Database: relational (SQLite preferred for zero-setup)
- Orchestration: agent framework or custom TypeScript
- LLM: any provider, or a mocked implementation (must run without an API key)

## Functional requirements

- Create, upload, or select a synthetic onboarding case containing: customer profile, identity details, address, employment/company info, supporting documents, basic risk indicators.
- At least three specialised agents, e.g. Document Completeness, Identity Consistency, Risk Indicator, Recommendation.
- A supervisor/orchestrator coordinates the workflow.
- Final recommendation: `APPROVE`, `REJECT`, or `REFER` (manual review), with an explanation of its basis.
- UI shows the execution trace, each agent's findings, and the final outcome.
- Agent failure or incomplete output is handled gracefully.
- Two autonomy modes:
  1. Human approval required (every case)
  2. Human review only on exception

## Engineering rules

- Strict TypeScript; no `any`. Shared, typed contracts for every agent input/output, validated at runtime.
- Each agent has an explicit goal, input, output, and role. Plain functions renamed "agents" are not acceptable.
- Orchestrator owns workflow state, controlled hand-offs, defined termination conditions, and retry/failure handling.
- Persist every step (audit trail): inputs, outputs, attempts, errors, timings, human decisions.
- Keep AI recommendations separate from executable actions: agents recommend; only the orchestrator's policy layer or a human commits a decision.
- Clear frontend/backend separation.
- Design so autonomy can be increased safely later (thresholds, confidence gates, policy config).
- Synthetic data only. Never use real customer or banking information.

## Deliverables

- Source code, setup instructions, `.env.example`
- Synthetic sample cases and DB schema/seed script
- At least one meaningful automated test
- Clear, incremental commit history
- README covering: architecture, agent responsibilities, workflow/orchestration, assumptions, completed functionality, known limitations, security considerations, productionisation, how to increase autonomy safely, AI tools used, and which decisions were made personally
