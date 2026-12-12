// Starts the backend on a throw-away database and the frontend on a separate port, runs Cypress, then stops both.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const dir = mkdtempSync(join(tmpdir(), 'dv-e2e-'));
const API_PORT = '4001';
const WEB_PORT = '5174';
const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

const env = {
  ...process.env,
  PORT: API_PORT,
  DATABASE_PATH: join(dir, 'e2e.db'),
  UPLOAD_DIR: join(dir, 'uploads'),
  CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
  RETRY_BACKOFF_MS: '0',
  AGENT_TIMEOUT_MS: '300',
  VITE_DEV_PROXY_TARGET: `http://localhost:${API_PORT}`,
};

const run = (args, opts = {}) => spawnSync(npm, args, { cwd: root, env, stdio: 'inherit', shell: isWin, ...opts });
const children = [];
const start = (args) => {
  const c = spawn(npm, args, { cwd: root, env, stdio: 'inherit', shell: isWin });
  children.push(c);
  return c;
};

async function waitFor(url, label) {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} did not start`);
}

function stop() {
  for (const c of children) {
    if (isWin && c.pid) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F']);
    else c.kill();
  }
  rmSync(dir, { recursive: true, force: true });
}

let code = 1;
try {
  if (run(['run', 'seed', '-w', 'backend']).status !== 0) throw new Error('seed failed');
  start(['run', 'start', '-w', 'backend']);
  start(['run', 'dev', '-w', 'frontend', '--', '--port', WEB_PORT, '--strictPort']);
  await waitFor(`http://localhost:${API_PORT}/api/health`, 'backend');
  await waitFor(`http://localhost:${WEB_PORT}/`, 'frontend');
  code = run(['run', 'cy:run', '-w', 'frontend', '--', ...process.argv.slice(2)]).status ?? 1;
} catch (e) {
  console.error(e);
} finally {
  stop();
}
process.exit(code);
