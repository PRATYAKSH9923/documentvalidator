CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  onboarding_status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  autonomy_mode TEXT NOT NULL,
  status TEXT NOT NULL,
  current_step TEXT NOT NULL,
  gate_outcome TEXT,
  gate_reasons_json TEXT,
  started_by TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT
);

-- The execution trace: one row per agent attempt.
CREATE TABLE IF NOT EXISTS agent_executions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES workflow_runs(id),
  stage TEXT NOT NULL,
  agent TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  status TEXT NOT NULL,
  input_json TEXT,
  output_json TEXT,
  error TEXT,
  started_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS recommendations (
  run_id TEXT PRIMARY KEY REFERENCES workflow_runs(id),
  decision TEXT NOT NULL,
  confidence REAL NOT NULL,
  rationale_json TEXT NOT NULL,
  proposed_action TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS human_decisions (
  run_id TEXT PRIMARY KEY REFERENCES workflow_runs(id),
  reviewer TEXT NOT NULL,
  decision TEXT NOT NULL,
  comment TEXT,
  overrode_ai INTEGER NOT NULL,
  decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES workflow_runs(id),
  case_id TEXT NOT NULL REFERENCES cases(id),
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  executed_at TEXT NOT NULL
);

-- Append-only: repositories expose insert and read, never update or delete.
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT,
  type TEXT NOT NULL,
  actor TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  roles_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  case_id TEXT,
  file_name TEXT NOT NULL,
  total_size INTEGER NOT NULL,
  total_chunks INTEGER NOT NULL,
  received_chunks_json TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS case_files (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  file_name TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  uploaded_by TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_case ON workflow_runs(case_id);
CREATE INDEX IF NOT EXISTS idx_exec_run ON agent_executions(run_id);
CREATE INDEX IF NOT EXISTS idx_audit_run ON audit_events(run_id);
