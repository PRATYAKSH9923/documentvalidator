import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, type Config } from '../src/config.js';
import { openDb } from '../src/db/db.js';
import { Repositories, type CaseRecord } from '../src/db/repositories.js';
import { seedDatabase } from '../src/db/seed.js';
import { MockLlmClient } from '../src/llm/mockLlmClient.js';
import { Supervisor } from '../src/orchestrator/supervisor.js';

/** Fixed clock so sample-case dates never drift out of date. */
export const FIXED_NOW = new Date('2026-12-12T12:00:00Z');

export function testConfig(overrides: Record<string, string> = {}): Config {
  const uploadDir = mkdtempSync(join(tmpdir(), 'docval-test-'));
  return loadConfig({ RETRY_BACKOFF_MS: '0', AGENT_TIMEOUT_MS: '150', UPLOAD_DIR: uploadDir, ...overrides });
}

export function createTestContext(overrides: Record<string, string> = {}) {
  const config = testConfig(overrides);
  const db = openDb(':memory:');
  const repos = new Repositories(db);
  seedDatabase(repos);
  const supervisor = new Supervisor({ repos, llm: new MockLlmClient(0), config, now: () => FIXED_NOW });

  const caseByRef = (reference: string): CaseRecord => {
    const found = repos.listCases().find((c) => c.reference === reference);
    if (!found) throw new Error('Unknown sample case ' + reference);
    return found;
  };

  return { config, db, repos, supervisor, caseByRef };
}
