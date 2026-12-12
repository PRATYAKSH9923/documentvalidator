# Backend Plan — Multi-Agent Onboarding Case Reviewer


## 1. Context

We are building the backend of a full-stack app in which specialised AI agents review a **synthetic** banking onboarding case and produce a consolidated recommendation (Approve / Reject / Refer). It is a 60-minute monitored exercise, so the design favours a small, strict, demonstrable core over breadth.

Current state: greenfield. `backend/server.ts` exists but is empty; there is no git repository yet. Local toolchain: Node 20.19, npm 10.8, git 2.32.

What the assessors look for, and where the backend answers it:

| Expectation | Backend answer |
|---|---|
| Real agents, not renamed functions | Each agent is an object with a goal, role, input schema, output schema and its own prompt and tools (§4) |
| Typed contracts between agents | Zod schemas are the single source of truth; TS types are inferred from them (§3) |
| Supervisor, controlled hand-offs, termination | Explicit state machine in the supervisor; agents never call each other (§5) |
| Failure and retry handling | Per-agent timeout, retry, output validation, degraded fallback (§5.3) |
| Auditability and explainability | Every attempt persisted, plus an append-only audit log (§6) |
| AI recommendation vs executable action | Agents only *propose*; a separate policy gate and action executor *act* (§5.4) |
| Two autonomy modes, path to more autonomy | Policy gate driven by mode and configurable thresholds (§5.4) |

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Runtime | Node 20 + TypeScript (`strict`, `noUncheckedIndexedAccess`) | Mandatory; strictness is assessed |
| HTTP | Express 4 | Fastest to stand up, universally readable |
| Validation / contracts | Zod | Runtime validation of LLM output and compile-time types from one definition |
| Database | SQLite via `better-sqlite3` | Relational, zero setup, single file, synchronous API keeps code short |
| Orchestration | Custom TypeScript supervisor | Shows the design is ours; no framework learning cost in 60 minutes |
| LLM | `LlmClient` interface with a `MockLlmClient` only | Demo shows the approach; runs offline and deterministically. A real provider is a second class behind the same interface |
| Auth | Opaque ephemeral bearer tokens held in memory, with roles | Proper login flow without external dependencies (§7.1) |
| Upload | Chunked upload: init → chunks → complete | Large files reach the backend without one huge request (§7.2) |
| Tests | Vitest + Supertest | Fast TS-native runner |
| Dev runner | `tsx watch` | No build step during the session |

Risk: `better-sqlite3` is a native module. Prebuilt binaries exist for Node 20 on Windows x64, so no compiler should be needed. If install fails, the fallback is `sql.js` behind the same repository layer.

## 3. Domain model and typed contracts

All in `src/domain/`, defined as Zod schemas with inferred types.

**`OnboardingCase`** (`case.ts`)
- `customerProfile`: fullName, dateOfBirth, nationality, customerType (`INDIVIDUAL` | `BUSINESS`)
- `identity`: documentType, documentNumber, nameOnDocument, dobOnDocument, expiryDate, issuingCountry
- `address`: line1, city, postcode, country, residencySinceYear
- `employment`: status, employerName or companyName, occupation, annualIncome, sourceOfFunds
- `documents[]`: type (`PASSPORT`, `PROOF_OF_ADDRESS`, `PROOF_OF_INCOME`, …), provided, issuedDate, extracted fields (name, address)
- `riskIndicators`: pepFlag, sanctionsHit, adverseMedia, highRiskCountry, expectedMonthlyVolume, cashIntensive

**Agent outputs** (`contracts.ts`). Every output extends a shared base:

```ts
Finding     = { code: string; severity: 'INFO'|'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'; message: string; evidence: string[] }
AgentResult = { agent: AgentName; status: 'OK'|'DEGRADED'|'FAILED'; findings: Finding[]; confidence: number /*0..1*/; summary: string }
```

- `DocumentCompletenessOutput` = base + `requiredDocuments[]`, `missingDocuments[]`, `expiredDocuments[]`, `isComplete`
- `IdentityConsistencyOutput` = base + `mismatches[] { field, sources, values }`, `isConsistent`
- `RiskAssessmentOutput` = base + `riskScore (0–100)`, `riskLevel`, `triggeredIndicators[]`
- `RecommendationOutput` = base + `decision ('APPROVE'|'REJECT'|'REFER')`, `rationale[]` (each item cites the upstream finding codes it relies on), `proposedAction`

**Workflow** (`workflow.ts`): `RunStatus`, `StepName`, `AutonomyMode` (`HUMAN_APPROVAL_REQUIRED` | `EXCEPTION_ONLY`), and `WorkflowState` (the blackboard that holds the case and each agent's validated output).

## 4. Agents

Common interface in `src/agents/agent.ts`:

```ts
interface Agent<I, O extends AgentResult> {
  name: AgentName; goal: string; role: string;
  inputSchema: ZodType<I>; outputSchema: ZodType<O>;
  selectInput(state: WorkflowState): I;          // the agent sees only what it needs
  run(input: I, ctx: AgentContext): Promise<O>;  // tools + LLM, returns unvalidated output
}
```

Each agent runs deterministic **tools** (pure rule checks that gather evidence), then asks the `LlmClient` for a structured judgement over that evidence. The supervisor validates the result against `outputSchema`.

| Agent | Goal | Input | Output | Tools |
|---|---|---|---|---|
| Document Completeness | Are all documents required for this customer type present and in date? | customerType, documents | `DocumentCompletenessOutput` | required-doc matrix, expiry check |
| Identity Consistency | Do name, DOB and address agree across profile, ID and documents? | profile, identity, address, documents | `IdentityConsistencyOutput` | normalised field comparison |
| Risk Indicator | Score financial-crime risk from the indicators | riskIndicators, employment, nationality | `RiskAssessmentOutput` | weighted scoring table |
| Recommendation | Consolidate the three results into a decision with reasons | the three upstream outputs only (not the raw case) | `RecommendationOutput` | decision guardrails |

Hard guardrails in the Recommendation agent, applied after the LLM so the model cannot override them: a sanctions hit can never be `APPROVE`; any upstream `FAILED` or `DEGRADED` agent forces `REFER`.

`MockLlmClient` returns deterministic structured output derived from the tool evidence, so the whole system behaves realistically with no API key.

## 5. Orchestration

### 5.1 Supervisor (`src/orchestrator/supervisor.ts`)
A state machine. The supervisor owns the `WorkflowState`; agents never call each other. After each step it decides the next step from the state.

```
            ┌→ DOCUMENT_COMPLETENESS ─┐
PENDING → ANALYSIS ─┼→ IDENTITY_CONSISTENCY ──┼→ RECOMMENDATION → POLICY_GATE ─┬→ AWAITING_HUMAN → (human decision) → COMPLETED
            └→ RISK_INDICATORS ───────┘                                 └→ AUTO_EXECUTED → COMPLETED
any step → FAILED (only if the run itself cannot continue)
```

Rule: independent work runs concurrently, dependent work runs in order.
- The three analysis agents do not depend on each other, so the `ANALYSIS` stage runs them with `Promise.allSettled`. One agent failing does not cancel the others.
- Recommendation depends on all three results, the gate depends on the recommendation, the action depends on the gate — these run strictly in sequence.
- Each execution row stores its stage and start time, so the trace still shows what ran in parallel and what waited.

### 5.2 Termination conditions
- Recommendation produced and gate resolved (normal end)
- `MAX_ATTEMPTS_PER_AGENT` (default 3) exhausted → agent marked `FAILED`, run continues degraded
- `AGENT_TIMEOUT_MS` (default 15 s) per attempt
- `MAX_STEPS` (default 10) and `RUN_DEADLINE_MS` as hard stops against loops

### 5.3 Failure handling (`src/orchestrator/runAgent.ts`)
One wrapper used for every agent: validate input → run with timeout → validate output with Zod → on throw, timeout or invalid output, retry with backoff → after the last attempt return a typed `FAILED` result instead of throwing. Every attempt is written to `agent_executions`.

- An analysis agent fails → the run continues; Recommendation is forced to `REFER`, citing the failed agent.
- The Recommendation agent fails → deterministic fallback recommendation `REFER` with status `DEGRADED`.
- `POST /runs` accepts an optional `simulateFailure: { agent, mode: 'THROW'|'MALFORMED'|'TIMEOUT', failAttempts }` so the behaviour can be demonstrated and tested.

### 5.4 Policy gate and actions (`policy.ts`, `actions/actionExecutor.ts`)
The recommendation is advice only. `policy.ts` decides who may act on it:

The requirement defines two modes, and the gate follows them literally:

- `HUMAN_APPROVAL_REQUIRED` → a human is always in the loop. Every run stops at `AWAITING_HUMAN`, whatever the recommendation.
- `EXCEPTION_ONLY` ("human review only on exception") → no human for clear-cut cases. A clear `APPROVE` or a clear `REJECT` is executed automatically. A human is pulled in only when the run is an **exception**, meaning any of:
  - the decision is `REFER`
  - any agent is `FAILED` or `DEGRADED`
  - recommendation confidence < `AUTO_MIN_CONFIDENCE`
  - signals conflict (for example `APPROVE` with a `HIGH` finding, or `REJECT` with no `HIGH`/`CRITICAL` finding to justify it)

The gate outcome and its reasons are stored on the run.

`ActionExecutor` is the only code that changes a case's onboarding status. It records the actor (`system:auto-policy` or the authenticated reviewer) and whether the human agreed with or overrode the AI.

Path to more autonomy: thresholds are configuration, each gate decision and each human override is stored, so agreement rate per decision type can be measured and the auto-execute envelope widened step by step (for example, shadow mode first, then low-risk approvals, then low-risk rejects).

## 6. Database (`src/db/schema.sql`)

| Table | Purpose |
|---|---|
| `cases` | id, reference, payload_json, onboarding_status, created_at |
| `workflow_runs` | id, case_id, autonomy_mode, status, current_step, gate_outcome, gate_reasons_json, started_at, ended_at |
| `agent_executions` | id, run_id, agent, attempt, status, input_json, output_json, error, started_at, duration_ms — this is the execution trace |
| `recommendations` | run_id, decision, confidence, rationale_json, proposed_action |
| `human_decisions` | run_id, reviewer, decision, comment, overrode_ai, decided_at |
| `actions` | run_id, case_id, action, actor, executed_at |
| `audit_events` | id, run_id, type, actor, detail_json, created_at — append-only |
| `users` | id, username, password_hash (scrypt), role — seeded demo users |
| `uploads` | id, purpose, case_id, file_name, total_size, total_chunks, received_chunks_json, sha256, status, created_by, created_at |
| `case_files` | id, case_id, file_name, size, sha256, storage_path, uploaded_by — supporting documents |

Tokens are deliberately **not** stored in the database; they live in memory and vanish on restart.

`src/db/seed.ts` loads `data/sample-cases.json`: five synthetic cases — clean approve, missing proof of address, name/DOB mismatch, sanctions hit, and a borderline medium-risk case.

## 7. API

| Method | Path | Purpose |
|---|---|---|
| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Liveness |
| POST | `/api/auth/login` | public | `{ username, password }` → `{ token, expiresAt, user }` |
| POST | `/api/auth/logout` | any | Revoke the current token |
| GET | `/api/auth/me` | any | Current user |
| GET | `/api/cases`, `/api/cases/:id` | any | List and read cases |
| POST | `/api/cases` | ANALYST | Create a case from the frontend form (JSON body); validates and stores only |
| POST | `/api/uploads` | ANALYST | Start a chunked upload |
| PUT | `/api/uploads/:id/chunks/:index` | ANALYST | Send one chunk (raw bytes) |
| GET | `/api/uploads/:id` | ANALYST | Which chunks have arrived (for resume) |
| POST | `/api/uploads/:id/complete` | ANALYST | Assemble, verify, and create the case or attach the file |
| POST | `/api/cases/:id/runs` | ANALYST | Start a run `{ autonomyMode, simulateFailure? }` → `202 { runId }`; with `?wait=true` → `201` and the finished run |
| GET | `/api/cases/:id/runs` | any | Run history for a case |
| GET | `/api/runs/:id` | any | Status, trace, agent findings, recommendation, gate outcome, action |
| POST | `/api/runs/:id/decision` | REVIEWER | Human decision `{ decision, comment }`; only valid in `AWAITING_HUMAN`; reviewer comes from the token |
| GET | `/api/runs/:id/audit` | any | Audit events |

The run does not depend on the HTTP request that started it, so by default `POST /runs` returns `202` immediately and a client can poll `GET /api/runs/:id` to watch the trace grow. While the agents are mocked a run takes milliseconds, so the frontend calls it with `?wait=true` and gets the finished run in one response; polling is switched on in the frontend when real, slower agents arrive. Errors use one shape: `{ error: { code, message, details? } }`.

### 7.1 Authentication (ephemeral tokens)
- One seeded demo user, `demo`, holding both roles (`ANALYST` and `REVIEWER`) to keep the demo and the frontend simple. Password hashed with Node's built-in `scrypt`; the demo credentials are listed in the README.
- Login issues an opaque token: 32 random bytes from `crypto.randomBytes`. Only its SHA-256 hash is kept, in an in-memory `Map` with an expiry (`TOKEN_TTL_MINUTES`, default 30). Restarting the server invalidates every token.
- `requireAuth` middleware reads `Authorization: Bearer <token>`, checks hash and expiry, and attaches `req.user`. `requireRole(...)` guards the write routes.
- The role checks stay on the routes, so splitting duties later (an analyst starts runs, a reviewer decides them) only needs a second seeded user. The actor on every audit event and action comes from the token, never from the request body.
- Login gets a small in-memory attempt limiter.

### 7.2 Chunked upload
Cases enter the system in three ways: pick a seeded case, fill in the frontend form (`POST /api/cases`, a small JSON body), or upload a file. Files always go through the chunked route below, never as one request.

How a 12 MB file travels: the browser never sends it as one request. It slices the file with `File.slice()` into 1 MB pieces and sends each piece as raw binary bytes (`application/octet-stream`, not JSON or base64, so there is no size inflation). A 12 MB file is therefore 1 small `init` request, 12 chunk requests of 1 MB each (a few can be in flight at once), and 1 `complete` request. If chunk 7 fails on a bad connection, only chunk 7 is sent again. The server writes each chunk straight to disk, so it never holds the whole file in memory.

1. `POST /api/uploads` `{ fileName, totalSize, totalChunks, sha256, purpose, caseId? }` → `{ uploadId, chunkSize }`. `purpose` is `CASE_JSON` (file holds one case or an array of cases) or `SUPPORTING_DOCUMENT` (file is attached to `caseId`).
2. `PUT /api/uploads/:id/chunks/:index` with `Content-Type: application/octet-stream`. Each chunk is written to `UPLOAD_DIR/<uploadId>/<index>.part`. Re-sending a chunk is idempotent, so the client can retry or resume. Chunks may arrive in any order and in parallel.
3. `POST /api/uploads/:id/complete` checks that every chunk is present, streams them in order into the final file, and verifies total size and SHA-256.
   - `CASE_JSON`: parse, validate each case with the `OnboardingCase` schema, insert, return the case ids. Invalid content → `422` with the Zod issues, nothing inserted.
   - `SUPPORTING_DOCUMENT`: store the file and add a `case_files` row. The file is stored and listed only; agents read the structured document metadata in the case, not the file bytes.
4. Limits: `MAX_CHUNK_BYTES` (default 1 MB), `MAX_UPLOAD_BYTES` (default 50 MB), extension allow-list, server-generated storage names (the client file name is never used as a path). Abandoned uploads are deleted after `UPLOAD_TTL_MINUTES`.

## 8. Folder layout

Monorepo: one parent folder, one git repository, npm workspaces.

```
DocumentValidator/              # repo root
  package.json                  # workspaces: shared, backend, frontend; root scripts (dev, test)
  README.md  .gitignore  CLAUDE.md
  shared/                       # @dv/shared: case.ts  contracts.ts  workflow.ts  api.ts
  frontend/                     # see frontend/PLAN.md
  backend/
    server.ts                   # entry: load config, open db, start app
    package.json  tsconfig.json  vitest.config.ts  .env.example  PLAN.md
    data/sample-cases.json
    src/
      app.ts                    # express app factory (used by tests)
      config.ts                 # env parsed with zod
      agents/       agent.ts  documentCompleteness.ts  identityConsistency.ts  riskIndicator.ts  recommendation.ts  registry.ts
      llm/          llmClient.ts  mockLlmClient.ts
      orchestrator/ supervisor.ts  runAgent.ts  policy.ts
      actions/      actionExecutor.ts
      auth/         tokenStore.ts  password.ts  middleware.ts
      uploads/      uploadService.ts
      db/           db.ts  schema.sql  seed.ts  repositories.ts
      routes/       auth.ts  cases.ts  uploads.ts  runs.ts
      middleware/   errorHandler.ts
    tests/          supervisor.test.ts  policy.test.ts  auth.test.ts  upload.test.ts  api.test.ts
```

`.env.example`: `PORT`, `DATABASE_PATH`, `CORS_ORIGIN`, `MAX_ATTEMPTS_PER_AGENT`, `AGENT_TIMEOUT_MS`, `AUTO_MIN_CONFIDENCE`, `TOKEN_TTL_MINUTES`, `UPLOAD_DIR`, `MAX_CHUNK_BYTES`, `MAX_UPLOAD_BYTES`, `UPLOAD_TTL_MINUTES`.

## 9. Build order (60-minute budget, one commit per step)

| # | Minutes | Step |
|---|---|---|
| 0 | 2 | `git init` at the repo root, root `package.json` with workspaces, save `PLAN.md`, `.gitignore` |
| 1 | 4 | Scaffold: backend package.json, tsconfig, config, Express app, health route |
| 2 | 7 | Domain schemas and contracts; sample cases |
| 3 | 6 | SQLite schema, repositories, seed script (cases and users) |
| 4 | 10 | Agent interface, `MockLlmClient`, four agents |
| 5 | 9 | `runAgent` wrapper, supervisor (parallel analysis stage), policy gate, action executor |
| 6 | 5 | Auth: token store, login, middleware, roles |
| 7 | 5 | Routes: cases, runs, decision, audit |
| 8 | 6 | Chunked upload service and routes |
| 9 | 4 | Tests |
| 10 | 2 | README sections for the backend, `.env.example`, final check |

Auth and chunked upload add roughly 11 minutes to the original scope, so the budget is tight. Steps 0–5 and 7 are the assessed core and are built first; if time runs short, chunked upload is cut down to `CASE_JSON` only.

## 10. Verification

- `npm run typecheck` — clean under strict mode.
- `npm test` — at minimum:
  - clean case + `EXCEPTION_ONLY` → auto-executed `APPROVE`, status `COMPLETED`
  - same case + `HUMAN_APPROVAL_REQUIRED` → `AWAITING_HUMAN`, no action row
  - sanctions case → never `APPROVE`; auto-executed `REJECT` in `EXCEPTION_ONLY`, `AWAITING_HUMAN` in the other mode
  - borderline case + `EXCEPTION_ONLY` → `REFER` → `AWAITING_HUMAN`
  - simulated agent failure → three attempts recorded, the other two agents still finish, run ends in `REFER` awaiting a human
  - malformed agent output → rejected by Zod and retried
  - decision endpoint rejects a run not in `AWAITING_HUMAN`
  - auth: no token → 401, expired token → 401, logged-out token → 401
  - upload: chunks sent out of order assemble correctly; wrong checksum or missing chunk → rejected; invalid case JSON → 422
- Manual: `npm run seed && npm run dev`, log in as `demo`, upload a case file in chunks, start a run for each sample case in both modes, read `GET /api/runs/:id`, submit a decision, and confirm `actions` and `audit_events` rows.

## 11. Security notes (for the README)

Synthetic data only; bearer-token auth with roles on every non-public route; tokens are random, hashed, short-lived and memory-only; passwords hashed with scrypt; Zod validation on every request body; parameterised SQL; CORS restricted to the frontend origin; body, chunk and upload size limits; uploaded file names never used as paths; the LLM never receives the power to act — only the action executor mutates case status. Not in scope for the exercise: real identity provider, token refresh, encryption at rest, malware scanning of uploads, PII redaction in logs.

## 12. Decisions

### Confirmed by you

| # | Topic | Decision |
|---|---|---|
| 1 | LLM provider | Mock only; the `LlmClient` interface stays so a real provider can be added |
| 2 | Database | SQLite |
| 3 | Execution | Independent work concurrent, dependent work sequential |
| 4 | Human in the loop | Follows the requirement: always in `HUMAN_APPROVAL_REQUIRED`; only on exception in `EXCEPTION_ONLY` |
| 5 | Agent ordering | Three analysis agents in parallel, then Recommendation |
| 6 | Case intake | Seeded cases, the frontend form, or file upload; files go up in chunks (case JSON files and supporting documents) |
| 7 | Authentication | Login with ephemeral in-memory bearer tokens |
| 8 | Repository layout | Monorepo: one parent folder with `backend/` and `frontend/` |
| 9 | Entry file | `backend/server.ts` stays the entry point, code under `backend/src/` |
| 10 | Clear-cut rejects | In `EXCEPTION_ONLY` a clear `REJECT` is executed with no human |
| 11 | Starting a run | `202` by default; `?wait=true` returns the finished run and is what the frontend uses while agents are mocked |
| 12 | Roles | One `demo` user with both roles, to save time; role checks stay in the code |
| 13 | Shared contracts | Zod schemas live in a separate `shared/` package used by backend and frontend |

### Assumptions I made from your comments

Tell me if either is wrong.

1. **Roles.** I read "go for it, as we have lack of time" as choosing the simpler option: one demo user who can both start runs and decide them.
2. **Supporting documents.** Uploaded document files are stored and listed, but agents read the structured document details inside the case, not the file contents.
