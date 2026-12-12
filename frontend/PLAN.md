# Frontend Plan — Multi-Agent Onboarding Case Reviewer


## 1. Context

The frontend is the window onto the multi-agent workflow defined in the backend plan. It lets a user log in, create, upload or select a synthetic onboarding case, start a review in one of two autonomy modes, read each agent's findings and the final recommendation, and give the human decision when one is required.

The brief asks the UI to "display the execution trace, agent findings, and final outcome", so the run screen is the centrepiece. The data is mocked for now, but every screen talks to the real HTTP API through one typed client, so swapping the mock agents for real services later needs no frontend change.

Current state: no `frontend/` folder exists yet.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Build | Vite + React 18 + TypeScript (`strict`) | Mandatory stack; fastest scaffold |
| Routing | React Router v6 | A handful of routes, guarded by auth |
| Server state | TanStack Query | Caching, loading and error states, cache invalidation after mutations |
| Client state | React context for auth only | Everything else is server state |
| Contracts | Separate `shared/` workspace package (`@dv/shared`) holding the Zod schemas and inferred types | One definition used by both sides; the frontend can also validate forms with the same schemas |
| Forms | React Hook Form + Zod resolver | The create-case form validates against the shared `OnboardingCase` schema |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) | Easy to manage, consistent spacing and colour without separate CSS files |
| Unit and component tests | Vitest + React Testing Library | Same runner as the backend |
| End-to-end tests | Cypress | Drives the real UI against the real backend with mock agents (§10) |
| Dev | Vite proxy `/api` → backend port | No CORS friction in development |

## 3. Monorepo layout

```
DocumentValidator/
  package.json                # workspaces: shared, backend, frontend
  shared/                     # @dv/shared — contracts only, no runtime logic
    package.json  tsconfig.json
    src/  case.ts  contracts.ts  workflow.ts  api.ts  index.ts
  backend/                    # imports @dv/shared
  frontend/                   # imports @dv/shared
```

- `case.ts`, `contracts.ts`, `workflow.ts` are the domain schemas that the backend plan placed in `backend/src/domain/`; they move here unchanged.
- `api.ts` adds the request and response shapes of each endpoint (`LoginRequest`, `RunDetailResponse`, `StartRunRequest`, `ApiErrorBody`, …), so the frontend client and the backend routes are typed from the same definitions.
- Dependency direction is one way: `backend → shared ← frontend`. Frontend and backend never import each other.

## 4. Screens and routes

| Route | Screen | What it shows |
|---|---|---|
| `/login` | Login | Username and password; demo credentials hinted on the page |
| `/cases` | Case list | Cases with reference, customer name, type, onboarding status, last run outcome; **New case** and **Upload case** buttons |
| `/cases/new` | Create case | Form for a new synthetic case |
| `/cases/:id` | Case detail | Case data in sections, attached files, run history, and the **Start review** panel |
| `/runs/:id` | Run detail | Workflow view, agent findings, recommendation, gate outcome, human decision, audit log |

All routes except `/login` sit behind a `RequireAuth` wrapper. A `401` from any call clears the session and returns the user to `/login`.

### 4.1 Create case form
- Sections matching the case model: customer profile, identity, address, employment or company, supporting documents (repeatable rows), risk indicators.
- Validated in the browser with the shared `OnboardingCase` schema, then sent to `POST /api/cases`. The backend validates again and stores it; no other processing happens at creation.
- A "Fill with sample data" button so the demo does not depend on typing.
- Because the form posts the same typed payload a real system would accept, pointing it at a real onboarding API later is a change of base URL only.

### 4.2 Start review panel (on case detail)
- **Autonomy mode** selector with a one-line explanation of each mode:
  - *Human approval required* — every recommendation waits for a person.
  - *Human review only on exception* — clear approvals and rejections are carried out automatically; a person is asked only when something is unclear or failed.
- **Scenario cards** — one card per situation, each with a title, a sentence on what will happen, and its own **Run** button:

| Card | What it sends | What the user should see |
|---|---|---|
| Normal run | no simulation | All agents succeed on the first attempt |
| Agent recovers after a retry | one agent throws once | Two attempts on that agent, run otherwise normal |
| Malformed agent output | one agent returns invalid data once | Output rejected by validation, retried, then succeeds |
| Agent timeout | one agent hangs once | Attempt times out, retry succeeds |
| Agent fails permanently | one agent fails every attempt | Agent `FAILED`, other agents finish, recommendation `REFER`, human asked |

  The four failure cards have a small agent picker (default: Identity Consistency). Each card maps to one typed `simulateFailure` value defined in `lib/scenarios.ts`.
- Starting a run navigates to `/runs/:id`.

### 4.3 Run detail (the main screen)
1. **Header** — case reference, autonomy mode, run status badge, total duration, **Refresh** button.
2. **Workflow strip** — `Analysis` → `Recommendation` → `Policy gate` → `Human decision` or `Auto-executed` → `Completed`. Analysis is drawn as three parallel lanes, one per agent, so it is visible that they ran side by side. Each node is done, degraded, failed or waiting.
3. **Agent cards** — the agent's goal in one line, status, confidence, summary, and its findings with severity badge, code, message and evidence. A card with more than one attempt shows an "Attempts" disclosure with each attempt's error and duration.
4. **Recommendation panel** — decision, confidence, and rationale. Each rationale line shows the finding codes it relies on; clicking a code scrolls to and highlights that finding.
5. **Gate panel** — auto-executed or sent to a human, with the stored reasons.
6. **Decision panel** — only while the run is `AWAITING_HUMAN`: approve / reject / refer and a required comment. If the choice differs from the AI recommendation it is marked as an override. Afterwards it is a read-only record of who decided what and when.
7. **Action panel** — what was actually executed and by which actor. Kept visually separate from the recommendation so "AI advised" and "system did" are not confused.
8. **Audit log** — collapsible, time-ordered.

### 4.4 Upload dialog
- From the case list: upload a case JSON file. From case detail: attach a supporting document.
- Shows file name, size, a progress bar by chunks, and states: hashing, uploading, verifying, done, failed.
- An invalid case file shows the validation issues from the backend (`422`).
- **Retry** re-sends only the missing chunks.

## 5. Data layer (`frontend/src/api/`)

- `client.ts` — one `request<T>()` wrapper over `fetch`: adds the bearer token, parses JSON, converts the backend's error body into a typed `ApiError`, handles `401` centrally. The base URL comes from `VITE_API_BASE_URL`. This file is the only place that knows how to reach the server.
- `auth.ts`, `cases.ts`, `runs.ts`, `uploads.ts` — one typed function per endpoint, using the request and response types from `@dv/shared`.
- `queries.ts` — hooks: `useCases`, `useCase`, `useCaseRuns`, `useRun`, `useRunAudit`; mutations `useCreateCase`, `useStartRun`, `useSubmitDecision`.

**No live updates for now.** With mock agents a run finishes in milliseconds, so the frontend starts a run with `wait=true`, receives the finished run in the response, puts it in the query cache and navigates to the run page. There is no interval polling. To stay ready for real, slow agents: `useRun` reads `VITE_RUN_POLL_MS` (default `0` = off); setting it turns on polling until the run reaches a terminal state, with no other code change. The **Refresh** button covers the manual case.

**Chunked upload** — `uploadFile(file, { purpose, caseId, onProgress, signal })`:
1. SHA-256 of the file with `crypto.subtle.digest`.
2. `POST /api/uploads` → `uploadId`, `chunkSize`.
3. `File.slice()` and `PUT` each chunk as raw bytes, three at a time, each retried up to three times.
4. `POST /api/uploads/:id/complete`.
5. Retry: `GET /api/uploads/:id` to learn which chunks arrived, send only the rest.

**Auth** (`src/auth/AuthContext.tsx`) — holds `{ user, token, expiresAt }` and exposes `login` and `logout`. The token is stored in `sessionStorage`:
- it survives a refresh or reload of the same tab;
- it is removed when the tab or browser is closed;
- it is not shared with other tabs, so a new tab needs its own login.

On top of that the token expires on the server after 30 minutes and is lost if the server restarts; either way the next call gets `401` and the user is sent to login.

## 6. Frontend folder layout

```
frontend/
  index.html  package.json  tsconfig.json  vite.config.ts  .env.example  PLAN.md
  src/
    main.tsx  App.tsx  routes.tsx  index.css        # index.css: Tailwind import + theme tokens
    api/          client.ts  auth.ts  cases.ts  runs.ts  uploads.ts  queries.ts
    auth/         AuthContext.tsx  RequireAuth.tsx
    pages/        LoginPage.tsx  CasesPage.tsx  CreateCasePage.tsx  CaseDetailPage.tsx  RunDetailPage.tsx
    components/
      case/       CaseForm.tsx  CaseSections.tsx  StartReviewPanel.tsx  ScenarioCard.tsx  RunHistory.tsx
      run/        WorkflowStrip.tsx  AgentCard.tsx  FindingList.tsx  RecommendationPanel.tsx
                  GatePanel.tsx  DecisionPanel.tsx  ActionPanel.tsx  AuditLog.tsx
      upload/     UploadDialog.tsx
      ui/         Badge.tsx  Button.tsx  Card.tsx  Field.tsx  Spinner.tsx  ErrorState.tsx
    lib/          format.ts  runStatus.ts  scenarios.ts  sampleCase.ts
  tests/          unit and component tests, mirroring src/ (see §10.1)
  cypress/
    e2e/          auth.cy.ts  cases.cy.ts  upload.cy.ts  review-modes.cy.ts  scenarios.cy.ts  decision.cy.ts
    fixtures/     clean-case.json  invalid-case.json  large-cases.json
    support/      commands.ts  e2e.ts
  cypress.config.ts
```

`.env.example`: `VITE_API_BASE_URL`, `VITE_RUN_POLL_MS`.

Practices applied throughout: pages fetch and compose, components only render props; no `any`; no API calls outside `src/api/`; pure logic lives in `lib/` and is unit-tested; one component per file.

## 7. UI conventions

- Every data view handles loading, empty, error (with retry) and data.
- Fixed colour meaning, defined once as Tailwind theme tokens: severity (`INFO` grey, `LOW` blue, `MEDIUM` amber, `HIGH` orange, `CRITICAL` red) and decision (`APPROVE` green, `REFER` amber, `REJECT` red). Colour is always paired with a text label.
- A persistent "Synthetic data only" note in the app header.
- Buttons that start a run, create a case or submit a decision are disabled while their request is in flight.

## 8. Build order (one commit per step)

1. `shared/` package: move domain schemas, add API shapes
2. Vite scaffold in `frontend/`, Tailwind, workspace wiring, proxy
3. API client, error type, auth context, login page, route guard
4. Case list and case detail
5. Create-case form
6. Start review panel with scenario cards, run history
7. Run detail: workflow strip, agent cards, recommendation, gate, action
8. Decision panel
9. Chunked upload client and dialog
10. Audit log, loading and error states pass
11. Unit and component tests (written alongside each step above, completed here)
12. Cypress setup and end-to-end specs

## 9. Changes this makes to the backend plan

Three small amendments, to be written into `backend/PLAN.md`:

1. **Shared contracts.** `backend/src/domain/` moves to the `shared/` package; the backend imports from `@dv/shared`.
2. **Create case endpoint.** `POST /api/cases` (JSON body, role `ANALYST`) is restored for the form. It validates and stores only.
3. **Run start.** `POST /api/cases/:id/runs` keeps returning `202 { runId }` by default and gains `?wait=true`, which returns the finished run. The frontend uses `wait=true` while agents are mocked.

## 10. Test cases

### 10.1 Unit and component tests (Vitest + React Testing Library)

Run with `npm test` in `frontend/`. Network calls are stubbed at `fetch`; no backend is needed.

| Area | File | Cases |
|---|---|---|
| Run status helpers | `lib/runStatus.test.ts` | `isTerminal` is true for `AWAITING_HUMAN`, `COMPLETED`, `FAILED` and false for `PENDING`, `RUNNING`; each status maps to a label and colour token; an unknown status does not compile (exhaustive switch) |
| Scenarios | `lib/scenarios.test.ts` | Each of the five cards produces the expected `simulateFailure` payload; "Normal run" sends none; every payload passes the shared `StartRunRequest` schema |
| Formatting | `lib/format.test.ts` | Durations, dates, confidence as percentage, file sizes |
| API client | `api/client.test.ts` | Adds the bearer header when a token exists; omits it otherwise; turns an error body into `ApiError` with code and message; a `401` clears the session and triggers logout; a non-JSON error response still yields an `ApiError` |
| Chunked upload | `api/uploads.test.ts` | A 2.5 MB blob produces three chunk requests of the right sizes; a failed chunk is retried and the upload succeeds; three failures on one chunk reject with the chunk index; progress is monotonic and ends at 100%; resume sends only the chunks the server reports missing; abort signal stops further requests |
| Auth context | `auth/AuthContext.test.tsx` | Login stores user and token in `sessionStorage`; logout clears both; state is restored from `sessionStorage` on mount; an expired stored token is discarded |
| Route guard | `auth/RequireAuth.test.tsx` | Unauthenticated user is redirected to `/login`; authenticated user sees the page |
| Case form | `case/CaseForm.test.tsx` | Required fields show errors and block submit; invalid date and negative income are rejected; adding and removing document rows works; "Fill with sample data" yields a valid form; a valid form calls `onSubmit` with a payload that passes the shared schema; a server `422` is shown against the form |
| Start review panel | `case/StartReviewPanel.test.tsx` | Both autonomy modes are selectable and the selected one is sent; five scenario cards render; clicking a card's Run calls the mutation with that scenario; buttons are disabled while a run is starting |
| Agent card | `run/AgentCard.test.tsx` | Renders findings with severity labels; shows the Attempts disclosure only when attempts > 1; `FAILED` agent shows the error and no confidence |
| Recommendation panel | `run/RecommendationPanel.test.tsx` | Shows decision, confidence and rationale; clicking a finding code calls the highlight handler with that code; a `DEGRADED` recommendation is labelled as a fallback |
| Workflow strip | `run/WorkflowStrip.test.tsx` | Three parallel lanes for the analysis stage; node states reflect agent statuses; shows `Auto-executed` or `Human decision` according to the gate outcome |
| Decision panel | `run/DecisionPanel.test.tsx` | Renders only for `AWAITING_HUMAN`; comment is required; choosing differently from the AI shows the override notice; submit sends decision and comment; read-only record after a decision exists |
| Gate and action panels | `run/GatePanel.test.tsx` | Lists gate reasons; action panel shows `system:auto-policy` or the reviewer as actor |
| Upload dialog | `upload/UploadDialog.test.tsx` | Progress updates as chunks finish; validation issues from a `422` are listed; Retry appears after a failure |
| Pages | `pages/CasesPage.test.tsx`, `pages/RunDetailPage.test.tsx` | Loading, empty, error-with-retry and data states |

### 10.2 End-to-end tests (Cypress)

Run with `npm run e2e` in `frontend/`. The script starts the backend on a separate test database (reseeded before the run), starts the frontend, waits for both, then runs Cypress. Agents are the deterministic mocks, so outcomes are stable.

Support: `cy.login()` logs in through the API and puts the session in `sessionStorage`, so only `auth.cy.ts` goes through the login form; `cy.uploadInChunks()` wraps the file input. Selectors use `data-testid` attributes, never CSS classes or visible text that may be reworded.

| Spec | Cases |
|---|---|
| `auth.cy.ts` | Visiting `/cases` logged out redirects to `/login`; wrong password shows an error and stays on login; correct login lands on the case list; reload keeps the session; logout returns to login and `/cases` is no longer reachable; a `401` from the API (token revoked) returns the user to login |
| `cases.cy.ts` | Seeded cases are listed; opening one shows all six data sections; creating a case with the form adds it to the list; submitting an empty form shows field errors and sends no request |
| `upload.cy.ts` | Uploading `large-cases.json` (bigger than one chunk) sends several chunk requests (asserted with `cy.intercept`) and the cases appear; `invalid-case.json` shows validation issues and creates nothing; a chunk forced to fail once is retried and the upload completes; attaching a supporting document lists it on the case |
| `review-modes.cy.ts` | Clean case + *exception only* → `APPROVE`, auto-executed, no decision form; clean case + *human approval required* → decision form shown, no action yet; sanctions case + *exception only* → `REJECT`, auto-executed; sanctions case + *human approval required* → waits for a human; borderline case → `REFER` and decision form in both modes |
| `scenarios.cy.ts` | One test per scenario card: normal run shows one attempt per agent; recover-after-retry shows two attempts and a normal outcome; malformed output shows a rejected attempt then success; timeout shows a timed-out attempt then success; permanent failure shows the agent `FAILED`, the other two done, recommendation `REFER`, decision form present |
| `decision.cy.ts` | Submitting without a comment is blocked; agreeing with the AI records the decision and shows the executed action with the user as actor; choosing differently shows the override notice and records an override; after deciding, the form is read-only and the audit log lists the run's events in order; the run appears in the case's run history with its outcome |

### 10.3 Other checks

- `npm run typecheck` at the repo root — `shared`, `backend` and `frontend` all clean under strict mode.
- Manual, with the backend seeded and running:
  1. Log in as `demo`; a wrong password shows an error. Refresh keeps the session; a new tab asks for login.
  2. Create a case with the form; upload a case JSON file larger than one chunk; both appear in the list.
  3. Clean case, *exception only*, Normal run → auto-executed `APPROVE`, no decision form.
  4. Same case, *human approval required* → decision form; submit; action shows the user as actor.
  5. Sanctions case, *exception only* → auto-executed `REJECT`.
  6. Borderline case → `REFER`, decision form in both modes.
  7. Each failure scenario card produces what its description says.
  8. Restart the backend → the next action returns to login.

## 11. Decisions

### Confirmed by you

| Topic | Decision |
|---|---|
| Time budget | Not a constraint for planning |
| Shared types | Separate `shared/` package |
| Styling | Tailwind |
| Token storage | `sessionStorage` |
| Failure simulation | A separate card per scenario |
| Live updates | Skipped while data is mocked |

### Assumptions I made from your comments

Tell me if any is wrong.

1. **Create-case form.** I read "just the functionality should work, and it should work with real APIs later" as: include the form, have it post to a real endpoint that only validates and stores, and keep it typed so a real API can replace the backend later.
2. **Skipping live updates.** I implemented this as "wait for the finished run in one response" plus a switch (`VITE_RUN_POLL_MS`) that turns polling on later. The backend keeps its `202` behaviour as the default.
3. **Scenario cards.** Five cards (normal, recovers after retry, malformed output, timeout, permanent failure), with an agent picker on the four failure cards instead of one card per agent per failure.
