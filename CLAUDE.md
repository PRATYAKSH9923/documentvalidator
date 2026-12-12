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

## Plans and agreed decisions

Detailed plans: `backend/PLAN.md` and `frontend/PLAN.md`. Read the relevant one before implementing. Do not start implementation until asked.

- Monorepo with npm workspaces: `shared/` (`@dv/shared`, Zod schemas and API types), `backend/`, `frontend/`. Backend and frontend import from `shared` only, never from each other.
- Backend: Express, SQLite (`better-sqlite3`), custom TypeScript supervisor, Vitest. Entry point is `backend/server.ts`, code under `backend/src/`.
- LLM is mocked only, behind an `LlmClient` interface.
- The three analysis agents run in parallel; Recommendation, policy gate and action run in sequence.
- Autonomy: `HUMAN_APPROVAL_REQUIRED` always waits for a human. `EXCEPTION_ONLY` auto-executes a clear `APPROVE` or `REJECT`; `REFER`, agent failure, low confidence or conflicting signals go to a human.
- Auth: login issues an ephemeral bearer token held in server memory; the browser keeps it in `sessionStorage`. One seeded `demo` user with both roles.
- Case intake: seeded cases, a create-case form (`POST /api/cases`), or file upload. Files are always uploaded in chunks.
- Run start returns `202` by default; the frontend uses `?wait=true` while agents are mocked. No interval polling for now (`VITE_RUN_POLL_MS=0`).
- Frontend: Vite, React, Tailwind, TanStack Query, React Hook Form. Failure simulation is shown as one card per scenario.
- Tests: Vitest for backend and frontend unit/component tests, Cypress for end-to-end. Use `data-testid` selectors in Cypress.

## Deliverables

- Source code, setup instructions, `.env.example`
- Synthetic sample cases and DB schema/seed script
- At least one meaningful automated test
- Clear, incremental commit history
- README covering: architecture, agent responsibilities, workflow/orchestration, assumptions, completed functionality, known limitations, security considerations, productionisation, how to increase autonomy safely, AI tools used, and which decisions were made personally
