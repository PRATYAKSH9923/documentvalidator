import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';
import { OnboardingCase, type OnboardingStatus } from '../domain/case.js';
import type { AgentName, Decision } from '../domain/contracts.js';
import type { AutonomyMode, GateOutcome, RunStatus } from '../domain/workflow.js';

const now = (): string => new Date().toISOString();

export interface CaseRecord {
  id: string;
  reference: string;
  onboardingStatus: OnboardingStatus;
  createdAt: string;
  payload: OnboardingCase;
}

export interface RunRecord {
  id: string;
  caseId: string;
  autonomyMode: AutonomyMode;
  status: RunStatus;
  currentStep: string;
  gateOutcome: GateOutcome | null;
  gateReasons: string[];
  startedBy: string;
  startedAt: string;
  endedAt: string | null;
}

export type ExecutionStatus = 'OK' | 'ERROR' | 'TIMEOUT' | 'INVALID_OUTPUT' | 'INVALID_INPUT';

export interface NewExecution {
  runId: string;
  stage: string;
  agent: AgentName;
  attempt: number;
  status: ExecutionStatus;
  input: unknown;
  output: unknown;
  error: string | null;
  startedAt: string;
  durationMs: number;
}

export interface ExecutionRecord extends NewExecution {
  id: number;
}

export interface RecommendationRecord {
  runId: string;
  decision: Decision;
  confidence: number;
  rationale: unknown;
  proposedAction: string;
}

export interface HumanDecisionRecord {
  runId: string;
  reviewer: string;
  decision: Decision;
  comment: string | null;
  overrodeAi: boolean;
  decidedAt: string;
}

export interface ActionRecord {
  id: number;
  runId: string;
  caseId: string;
  action: string;
  actor: string;
  executedAt: string;
}

export interface AuditEventRecord {
  id: number;
  runId: string | null;
  type: string;
  actor: string;
  detail: unknown;
  createdAt: string;
}

export interface UserRecord {
  id: string;
  username: string;
  passwordHash: string;
  roles: string[];
}

export interface UploadRecord {
  id: string;
  purpose: 'CASE_JSON' | 'SUPPORTING_DOCUMENT';
  caseId: string | null;
  fileName: string;
  totalSize: number;
  totalChunks: number;
  receivedChunks: number[];
  sha256: string;
  status: 'IN_PROGRESS' | 'ASSEMBLING' | 'COMPLETED' | 'EXPIRED';
  createdBy: string;
  createdAt: string;
}

export interface CaseFileRecord {
  id: string;
  caseId: string;
  fileName: string;
  size: number;
  sha256: string;
  storagePath: string;
  uploadedBy: string;
}

// better-sqlite3 returns untyped rows; each repository method narrows them explicitly.
type Row = Record<string, unknown>;
const str = (v: unknown): string => String(v);
const optStr = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v);
const json = (v: unknown): unknown => JSON.parse(str(v));

export class Repositories {
  constructor(private readonly db: Db) {}

  /** Run several writes atomically. */
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  // ---- cases ----
  insertCase(payload: OnboardingCase): CaseRecord {
    const id = randomUUID();
    const createdAt = now();
    this.db
      .prepare('INSERT INTO cases (id, reference, payload_json, onboarding_status, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, payload.reference, JSON.stringify(payload), 'PENDING', createdAt);
    return { id, reference: payload.reference, onboardingStatus: 'PENDING', createdAt, payload };
  }

  caseReferenceExists(reference: string): boolean {
    return this.db.prepare('SELECT 1 FROM cases WHERE reference = ?').get(reference) !== undefined;
  }

  private mapCase(r: Row): CaseRecord {
    return {
      id: str(r['id']),
      reference: str(r['reference']),
      onboardingStatus: str(r['onboarding_status']) as OnboardingStatus,
      createdAt: str(r['created_at']),
      payload: OnboardingCase.parse(json(r['payload_json'])),
    };
  }

  listCases(): CaseRecord[] {
    return (this.db.prepare('SELECT * FROM cases ORDER BY reference').all() as Row[]).map((r) => this.mapCase(r));
  }

  getCase(id: string): CaseRecord | undefined {
    const r = this.db.prepare('SELECT * FROM cases WHERE id = ?').get(id) as Row | undefined;
    return r ? this.mapCase(r) : undefined;
  }

  setOnboardingStatus(caseId: string, status: OnboardingStatus): void {
    this.db.prepare('UPDATE cases SET onboarding_status = ? WHERE id = ?').run(status, caseId);
  }

  // ---- runs ----
  createRun(caseId: string, autonomyMode: AutonomyMode, startedBy: string): RunRecord {
    const id = randomUUID();
    const startedAt = now();
    this.db
      .prepare(
        'INSERT INTO workflow_runs (id, case_id, autonomy_mode, status, current_step, started_by, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, caseId, autonomyMode, 'PENDING', 'PENDING', startedBy, startedAt);
    return {
      id,
      caseId,
      autonomyMode,
      status: 'PENDING',
      currentStep: 'PENDING',
      gateOutcome: null,
      gateReasons: [],
      startedBy,
      startedAt,
      endedAt: null,
    };
  }

  updateRun(
    id: string,
    patch: {
      status?: RunStatus;
      currentStep?: string;
      gateOutcome?: GateOutcome;
      gateReasons?: string[];
      ended?: boolean;
    },
  ): void {
    const sets: string[] = [];
    const args: string[] = [];
    if (patch.status) {
      sets.push('status = ?');
      args.push(patch.status);
    }
    if (patch.currentStep) {
      sets.push('current_step = ?');
      args.push(patch.currentStep);
    }
    if (patch.gateOutcome) {
      sets.push('gate_outcome = ?');
      args.push(patch.gateOutcome);
    }
    if (patch.gateReasons) {
      sets.push('gate_reasons_json = ?');
      args.push(JSON.stringify(patch.gateReasons));
    }
    if (patch.ended) {
      sets.push('ended_at = ?');
      args.push(now());
    }
    if (sets.length === 0) return;
    this.db.prepare('UPDATE workflow_runs SET ' + sets.join(', ') + ' WHERE id = ?').run(...args, id);
  }

  private mapRun(r: Row): RunRecord {
    const reasons = optStr(r['gate_reasons_json']);
    return {
      id: str(r['id']),
      caseId: str(r['case_id']),
      autonomyMode: str(r['autonomy_mode']) as AutonomyMode,
      status: str(r['status']) as RunStatus,
      currentStep: str(r['current_step']),
      gateOutcome: optStr(r['gate_outcome']) as GateOutcome | null,
      gateReasons: reasons ? (JSON.parse(reasons) as string[]) : [],
      startedBy: str(r['started_by']),
      startedAt: str(r['started_at']),
      endedAt: optStr(r['ended_at']),
    };
  }

  getRun(id: string): RunRecord | undefined {
    const r = this.db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id) as Row | undefined;
    return r ? this.mapRun(r) : undefined;
  }

  listRunsForCase(caseId: string): RunRecord[] {
    return (
      this.db.prepare('SELECT * FROM workflow_runs WHERE case_id = ? ORDER BY started_at DESC').all(caseId) as Row[]
    ).map((r) => this.mapRun(r));
  }

  /** Atomic compare-and-set so two concurrent decisions cannot both win. */
  transitionRun(id: string, from: RunStatus, to: RunStatus, ended: boolean): boolean {
    const res = this.db
      .prepare('UPDATE workflow_runs SET status = ?, current_step = ?, ended_at = ? WHERE id = ? AND status = ?')
      .run(to, to, ended ? now() : null, id, from);
    return res.changes === 1;
  }

  // ---- executions (trace) ----
  insertExecution(e: NewExecution): void {
    this.db
      .prepare(
        'INSERT INTO agent_executions (run_id, stage, agent, attempt, status, input_json, output_json, error, started_at, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        e.runId,
        e.stage,
        e.agent,
        e.attempt,
        e.status,
        JSON.stringify(e.input ?? null),
        JSON.stringify(e.output ?? null),
        e.error,
        e.startedAt,
        e.durationMs,
      );
  }

  listExecutions(runId: string): ExecutionRecord[] {
    return (this.db.prepare('SELECT * FROM agent_executions WHERE run_id = ? ORDER BY id').all(runId) as Row[]).map(
      (r) => ({
        id: num(r['id']),
        runId: str(r['run_id']),
        stage: str(r['stage']),
        agent: str(r['agent']) as AgentName,
        attempt: num(r['attempt']),
        status: str(r['status']) as ExecutionStatus,
        input: json(r['input_json']),
        output: json(r['output_json']),
        error: optStr(r['error']),
        startedAt: str(r['started_at']),
        durationMs: num(r['duration_ms']),
      }),
    );
  }

  // ---- recommendation, decisions, actions ----
  saveRecommendation(r: RecommendationRecord): void {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO recommendations (run_id, decision, confidence, rationale_json, proposed_action) VALUES (?, ?, ?, ?, ?)',
      )
      .run(r.runId, r.decision, r.confidence, JSON.stringify(r.rationale), r.proposedAction);
  }

  getRecommendation(runId: string): RecommendationRecord | undefined {
    const r = this.db.prepare('SELECT * FROM recommendations WHERE run_id = ?').get(runId) as Row | undefined;
    if (!r) return undefined;
    return {
      runId: str(r['run_id']),
      decision: str(r['decision']) as Decision,
      confidence: num(r['confidence']),
      rationale: json(r['rationale_json']),
      proposedAction: str(r['proposed_action']),
    };
  }

  insertHumanDecision(d: HumanDecisionRecord): void {
    this.db
      .prepare(
        'INSERT INTO human_decisions (run_id, reviewer, decision, comment, overrode_ai, decided_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(d.runId, d.reviewer, d.decision, d.comment, d.overrodeAi ? 1 : 0, d.decidedAt);
  }

  getHumanDecision(runId: string): HumanDecisionRecord | undefined {
    const r = this.db.prepare('SELECT * FROM human_decisions WHERE run_id = ?').get(runId) as Row | undefined;
    if (!r) return undefined;
    return {
      runId: str(r['run_id']),
      reviewer: str(r['reviewer']),
      decision: str(r['decision']) as Decision,
      comment: optStr(r['comment']),
      overrodeAi: num(r['overrode_ai']) === 1,
      decidedAt: str(r['decided_at']),
    };
  }

  insertAction(a: Omit<ActionRecord, 'id' | 'executedAt'>): void {
    this.db
      .prepare('INSERT INTO actions (run_id, case_id, action, actor, executed_at) VALUES (?, ?, ?, ?, ?)')
      .run(a.runId, a.caseId, a.action, a.actor, now());
  }

  getActionForRun(runId: string): ActionRecord | undefined {
    const r = this.db.prepare('SELECT * FROM actions WHERE run_id = ?').get(runId) as Row | undefined;
    if (!r) return undefined;
    return {
      id: num(r['id']),
      runId: str(r['run_id']),
      caseId: str(r['case_id']),
      action: str(r['action']),
      actor: str(r['actor']),
      executedAt: str(r['executed_at']),
    };
  }

  // ---- audit (append-only) ----
  audit(runId: string | null, type: string, actor: string, detail: unknown): void {
    this.db
      .prepare('INSERT INTO audit_events (run_id, type, actor, detail_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(runId, type, actor, JSON.stringify(detail ?? null), now());
  }

  listAudit(runId: string): AuditEventRecord[] {
    return (this.db.prepare('SELECT * FROM audit_events WHERE run_id = ? ORDER BY id').all(runId) as Row[]).map(
      (r) => ({
        id: num(r['id']),
        runId: optStr(r['run_id']),
        type: str(r['type']),
        actor: str(r['actor']),
        detail: json(r['detail_json']),
        createdAt: str(r['created_at']),
      }),
    );
  }

  // ---- users ----
  insertUser(username: string, passwordHash: string, roles: string[]): void {
    this.db
      .prepare(
        'INSERT INTO users (id, username, password_hash, roles_json) VALUES (?, ?, ?, ?) ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash, roles_json = excluded.roles_json',
      )
      .run(randomUUID(), username, passwordHash, JSON.stringify(roles));
  }

  getUserByUsername(username: string): UserRecord | undefined {
    const r = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Row | undefined;
    if (!r) return undefined;
    return {
      id: str(r['id']),
      username: str(r['username']),
      passwordHash: str(r['password_hash']),
      roles: json(r['roles_json']) as string[],
    };
  }

  // ---- uploads ----
  insertUpload(u: UploadRecord): void {
    this.db
      .prepare(
        'INSERT INTO uploads (id, purpose, case_id, file_name, total_size, total_chunks, received_chunks_json, sha256, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        u.id,
        u.purpose,
        u.caseId,
        u.fileName,
        u.totalSize,
        u.totalChunks,
        JSON.stringify(u.receivedChunks),
        u.sha256,
        u.status,
        u.createdBy,
        u.createdAt,
      );
  }

  private mapUpload(r: Row): UploadRecord {
    return {
      id: str(r['id']),
      purpose: str(r['purpose']) as UploadRecord['purpose'],
      caseId: optStr(r['case_id']),
      fileName: str(r['file_name']),
      totalSize: num(r['total_size']),
      totalChunks: num(r['total_chunks']),
      receivedChunks: json(r['received_chunks_json']) as number[],
      sha256: str(r['sha256']),
      status: str(r['status']) as UploadRecord['status'],
      createdBy: str(r['created_by']),
      createdAt: str(r['created_at']),
    };
  }

  getUpload(id: string): UploadRecord | undefined {
    const r = this.db.prepare('SELECT * FROM uploads WHERE id = ?').get(id) as Row | undefined;
    return r ? this.mapUpload(r) : undefined;
  }

  listUploadsByStatus(status: UploadRecord['status']): UploadRecord[] {
    return (this.db.prepare('SELECT * FROM uploads WHERE status = ?').all(status) as Row[]).map((r) =>
      this.mapUpload(r),
    );
  }

  setUploadChunks(id: string, receivedChunks: number[]): void {
    this.db.prepare('UPDATE uploads SET received_chunks_json = ? WHERE id = ?').run(JSON.stringify(receivedChunks), id);
  }

  setUploadStatus(id: string, status: UploadRecord['status']): void {
    this.db.prepare('UPDATE uploads SET status = ? WHERE id = ?').run(status, id);
  }

  insertCaseFile(f: CaseFileRecord): void {
    this.db
      .prepare(
        'INSERT INTO case_files (id, case_id, file_name, size, sha256, storage_path, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(f.id, f.caseId, f.fileName, f.size, f.sha256, f.storagePath, f.uploadedBy);
  }

  listCaseFiles(caseId: string): CaseFileRecord[] {
    return (this.db.prepare('SELECT * FROM case_files WHERE case_id = ?').all(caseId) as Row[]).map((r) => ({
      id: str(r['id']),
      caseId: str(r['case_id']),
      fileName: str(r['file_name']),
      size: num(r['size']),
      sha256: str(r['sha256']),
      storagePath: str(r['storage_path']),
      uploadedBy: str(r['uploaded_by']),
    }));
  }
}
