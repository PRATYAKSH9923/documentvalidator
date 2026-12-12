import { createApp } from './src/app.js';
import { loadConfig } from './src/config.js';
import { openDb } from './src/db/db.js';
import { Repositories } from './src/db/repositories.js';

const config = loadConfig();
const repos = new Repositories(openDb(config.DATABASE_PATH));
const app = createApp({ config, repos });

app.listen(config.PORT, () => {
  console.log('Backend listening on http://localhost:' + config.PORT);
});
