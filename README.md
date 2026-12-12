# Multi-Agent Onboarding Case Reviewer

Specialised AI agents review a **synthetic** banking onboarding case and produce a consolidated `APPROVE` / `REJECT` / `REFER` recommendation. A supervisor coordinates the agents, a policy gate decides whether a human must sign off, and every step is persisted as an audit trail.

> **Status:** the backend is complete and tested. The React frontend is **not built yet** (`frontend/` is empty). Everything below describes the backend and its HTTP API; the trace, findings and outcome are all available from `GET /api/runs/:id`.

All data is synthetic. No real customer or banking information is used anywhere.

## Setup

Requires Node 20+.

```bash
npm install                      # installs the backend workspace
cp backend/.env.example backend/.env
npm run seed                     # creates backend/data/app.db with 5 sample cases and the demo user
npm run dev                      # API on http://localhost:4000
npm test                         # 41 automated tests
npm run typecheck                # strict TypeScript, no `any`
```

No API key is needed: the LLM is a deterministic mock behind an `LlmClient` interface.

Demo login (synthetic, seeded): username `demo`, password `demo-password`. The user holds both roles, `ANALYST` (start runs, upload) and `REVIEWER` (decide).

### Try it

```bash
TOKEN=$(curl -s localhost:4000/api/auth/login -H 'content-type: application/json' \
  -d '{"username":"demo","password":"demo-password"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s localhost:4000/api/cases -H "authorization: Bearer $TOKEN"
curl -s -X POST localhost:4000/api/cases/<caseId>/runs -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"autonomyMode":"EXCEPTION_ONLY"}'      # 202 { runId }
curl -s localhost:4000/api/runs/<runId> -H "authorization: Bearer $TOKEN"           # trace, findings, outcome
```

Add `"simulateFailure":{"agent":"RISK_INDICATOR","mode":"THROW","failAttempts":3}` to the run request to watch retries and degradation (`mode`: `THROW`, `MALFORMED`, `TIMEOUT`).

## Architecture

```
frontend/ (planned)          backend/
  React + TS   ──HTTP──▶  routes ─▶ Supervisor ─▶ runAgent ─▶ Agent ─▶ tools + LlmClient
                            │            │            │
                            │            ├─▶ policy gate ─▶ ActionExecutor (only writer of case status)
                            ▼            ▼
                         SQLite: cases, runs, agent_executions, recommendations,
                                 human_decisions, actions, audit_events, uploads, users
```

- **Zod schemas are the single source of truth.** Every agent input and output is defined in `src/domain/` as a schema; TypeScript types are inferred from it, and the same schema validates at runtime.
- **Clear separation.** `src/agents` (what agents think), `src/orchestrator` (workflow, retries, policy), `src/actions` (the only code that changes onboarding status), `src/routes` (HTTP only), `src/db` (persistence).

## Agent responsibilities

Each agent is an object with a goal, role, input schema, output schema, an input selector (it sees only what it needs), a `run` method and a typed fallback. Agents run deterministic **tools** (pure rule checks) to gather evidence, then ask the `LlmClient` for a structured judgement.

| Agent | Goal | Sees | Tools |
|---|---|---|---|
| Document Completeness | Required documents present and in date? | customer type, documents | required-document matrix, expiry / staleness check |
| Identity Consistency | Name, DOB and address agree across profile, ID and documents? | profile, identity, address, documents | normalised comparison, name-variant detection |
| Risk Indicator | Financial-crime risk score | risk indicators, employment, nationality | weighted scoring table |
| Recommendation | Consolidate into a decision with cited reasons | the three upstream outputs only, never the raw case | guardrails |

**Guardrails** run after the model so it cannot override them: a critical finding (e.g. sanctions hit) can never be approved; any `FAILED`/`DEGRADED` upstream agent forces `REFER`; an approval cannot stand with a HIGH finding.

## Workflow and orchestration

```
PENDING → ANALYSIS (3 agents in parallel) → RECOMMENDATION → POLICY_GATE ─┬→ AWAITING_HUMAN → human decision → COMPLETED
                                                                          └→ AUTO_EXECUTED → COMPLETED
```

- The **supervisor** owns the workflow state. Agents never call each other. The next step is derived purely from state (`nextStep`), so hand-offs are controlled in one place.
- Independent work is concurrent (`Promise.allSettled`, one failure does not cancel the others); dependent work is sequential.
- **Termination:** normal completion; `MAX_ATTEMPTS_PER_AGENT` exhausted (run continues degraded); `AGENT_TIMEOUT_MS` per attempt; `MAX_STEPS` and `RUN_DEADLINE_MS` as hard stops.
- **Failure handling** (`runAgent`): validate input, run with timeout, validate output with Zod, retry with exponential backoff, then return a typed `FAILED` fallback instead of throwing. A failed analysis agent forces `REFER`; a failed Recommendation agent falls back to a deterministic `REFER` marked `DEGRADED`.
- **Agents recommend, they never act.** Only the policy gate (automatic path) or an authenticated human commits a decision, and only through `ActionExecutor`.

### Autonomy modes

| Mode | Behaviour |
|---|---|
| `HUMAN_APPROVAL_REQUIRED` | Every run stops at `AWAITING_HUMAN`, whatever the recommendation. |
| `EXCEPTION_ONLY` | A clear `APPROVE` or `REJECT` executes automatically. A human is pulled in on any exception: decision is `REFER`; any agent `FAILED`/`DEGRADED`; confidence below `AUTO_MIN_CONFIDENCE`; conflicting signals (approve with a HIGH finding, reject with none); or a decision outside `AUTO_EXECUTABLE_DECISIONS`. |

Gate outcome and reasons are stored on the run and shown in the API.

## API

All routes except health and login need `Authorization: Bearer <token>`. Errors use one shape: `{ error: { code, message, details? } }`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Liveness |
| POST | `/api/auth/login` · `/logout` · GET `/me` | public / any | Ephemeral bearer-token session |
| GET | `/api/cases`, `/api/cases/:id` | any | List and read cases |
| POST | `/api/cases/:id/runs` | ANALYST | Start a run `{ autonomyMode, simulateFailure? }` → `202 { runId }` |
| GET | `/api/cases/:id/runs` | any | Run history |
| GET | `/api/runs/:id` | any | Status, execution trace, per-agent findings, recommendation, gate, human decision, action |
| POST | `/api/runs/:id/decision` | REVIEWER | `{ decision, comment? }`; only while `AWAITING_HUMAN` (else 409) |
| GET | `/api/runs/:id/audit` | any | Append-only audit events |
| POST | `/api/uploads` | ANALYST | Start a chunked upload |
| PUT | `/api/uploads/:id/chunks/:index` | ANALYST | One chunk, raw `application/octet-stream` |
| GET | `/api/uploads/:id` | ANALYST | Received chunks (for resume) |
| POST | `/api/uploads/:id/complete` | ANALYST | Assemble, verify size and SHA-256, create cases or attach the file |

Cases enter the system two ways only: the seeded samples, or a file uploaded in chunks (`CASE_JSON`, or a `SUPPORTING_DOCUMENT` attached to a case). Chunks are sent in any order, re-sending is idempotent, and only missing chunks need resending. Invalid case content is rejected with `422` and Zod issues and nothing is inserted.

## Persistence and audit

Every agent attempt is a row in `agent_executions` (stage, attempt, status, input, output, error, start, duration). Recommendations, human decisions (including whether the human overrode the AI), executed actions and lifecycle events are stored, and `audit_events` is append-only (the repository exposes insert and read only). Schema: `backend/src/db/schema.sql`. Seed: `backend/src/db/seed.ts` + `backend/data/sample-cases.json`.

Sample cases: `CASE-1001` clean approve · `CASE-1002` missing proof of address · `CASE-1003` name and DOB mismatch · `CASE-1004` sanctions hit · `CASE-1005` borderline medium risk.

## Completed functionality

- Four agents, supervisor with parallel analysis stage, retry / timeout / validation / graceful degradation
- Both autonomy modes, configurable policy gate, human decision with override tracking
- Full persistence and audit trail; simulated failures for demonstration
- Token auth with roles, scrypt password hashing, login rate limit
- Chunked, resumable, checksum-verified upload
- 41 tests: supervisor, policy and guardrails, auth, upload, and end-to-end API

## Known limitations

- **No frontend yet.** The execution trace, findings and outcome UI is not built; the API serves everything it needs.
- The LLM is a deterministic mock. It exercises the pipeline realistically but does not reason about free text. A real provider is one class behind `LlmClient`.
- Agents read structured document metadata in the case, not the bytes of uploaded files (no OCR or extraction).
- Runs execute in-process: a server restart mid-run leaves the run in its last recorded state. Tokens are in memory and vanish on restart. Rate limiting is in memory and per process.
- One seeded user holds both roles, so the same person can start a run and decide it (no four-eyes rule yet).
- Document age checks use the current date, so the sample cases will go stale over time.
- Case JSON uploads are parsed in memory (bounded by `MAX_UPLOAD_BYTES`).

## Security considerations

Synthetic data only. Bearer tokens are 32 random bytes, only their SHA-256 is held, they expire (`TOKEN_TTL_MINUTES`) and live in memory only. Passwords use scrypt with a per-user salt and constant-time comparison; login does equal work for unknown users and is rate limited. Roles are enforced on every write route, and the acting user always comes from the token, never the request body. Zod validates every request body; SQL is parameterised; CORS is limited to the frontend origin; body, chunk and upload sizes are capped; uploaded file names are never used as paths (server-generated names, extension allow-list); the model has no power to act, since only `ActionExecutor` mutates case status. Not in scope here: a real identity provider, token refresh, encryption at rest, malware scanning of uploads, PII redaction in logs.

## Productionisation

Replace SQLite with Postgres and the in-process run with a durable job queue so runs survive restarts and scale out; use a real identity provider with separate analyst and reviewer identities and a four-eyes rule; add a real `LlmClient` with prompt versioning, evaluation sets and cost / latency budgets; store uploads in object storage with virus scanning and extraction; ship structured logs and metrics (agent latency, retry rate, override rate); add schema migrations and backups; make audit storage tamper-evident.

## Increasing autonomy safely

Autonomy is configuration, not code: `AUTO_MIN_CONFIDENCE`, `AUTO_EXECUTABLE_DECISIONS` and the autonomy mode feed a pure, unit-tested `evaluateGate`. Every gate decision and every human override is stored, so agreement rate per decision type can be measured. Widen in steps: (1) run in shadow mode, recording what the gate would have done while a human still decides; (2) auto-execute only low-risk `APPROVE`; (3) add clear `REJECT`; (4) lower the confidence threshold only while the measured override rate stays under an agreed limit. Guardrails sit after the model and the gate stays pure, so widening the envelope never weakens the hard rules (a sanctions hit is never approved).

## AI tools used

Built with **Claude Code** (Anthropic's CLI agent). Claude drafted the plan and implemented the code, tests and this document in the working session, and every commit carries a `Co-Authored-By` trailer. The product itself calls no external AI service: its agents use the mock `LlmClient`.

## Decisions made personally

These were chosen by the developer, not by the AI (recorded in `backend/PLAN.md` §12): mock-only LLM; SQLite; independent work concurrent and dependent work sequential; three analysis agents in parallel then Recommendation; the human-in-the-loop semantics of the two autonomy modes (always in approval mode, only on exception otherwise, including auto-executed clear rejects); cases enter only via seeded data or chunked file upload; ephemeral in-memory bearer-token auth; monorepo with `backend/` and `frontend/`; `server.ts` as the entry point; `202` + polling for runs; a single demo user holding both roles to save time.

The AI made the remaining implementation choices (risk scoring weights, name-variant rule, guardrail set, confidence heuristics in the mock), which should be reviewed before relying on them.
