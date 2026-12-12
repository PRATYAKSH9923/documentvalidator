// Starts each service as its own process: API (backend) and web (frontend).
// Ctrl+C stops both. Run a single service with "npm run dev:api" or "npm run dev:web".
import { spawn } from 'node:child_process';

const services = [
  { name: 'api', script: 'dev:api' },
  { name: 'web', script: 'dev:web' },
];

const children = services.map(({ name, script }) => {
  const child = spawn('npm', ['run', script], { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = '[' + name + '] ';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (data) => {
      for (const line of String(data).split(/\r?\n/)) if (line) console.log(prefix + line);
    });
  }
  child.on('exit', (code) => {
    console.log(prefix + 'exited with code ' + code);
    stopAll();
  });
  return child;
});

let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.pid === undefined) continue;
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
