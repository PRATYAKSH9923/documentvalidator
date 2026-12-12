import { createApp } from './src/app.js';
import { loadConfig } from './src/config.js';
import { openDb } from './src/db/db.js';
import { Repositories } from './src/db/repositories.js';
import { MockLlmClient } from './src/llm/mockLlmClient.js';
import { Supervisor } from './src/orchestrator/supervisor.js';
import { UploadService } from './src/uploads/uploadService.js';

const config = loadConfig();
const repos = new Repositories(openDb(config.DATABASE_PATH));
// Mock model: runs offline with no API key. Swap in a real LlmClient here.
const supervisor = new Supervisor({ repos, llm: new MockLlmClient(), config });
const uploads = new UploadService(repos, config);
const app = createApp({ config, repos, supervisor, uploads });

// Abandoned uploads are deleted after UPLOAD_TTL_MINUTES.
setInterval(() => uploads.sweepExpired(), 60_000).unref();

app.listen(config.PORT, () => {
  console.log('Backend listening on http://localhost:' + config.PORT);
});
