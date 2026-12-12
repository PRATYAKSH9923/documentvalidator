import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { z } from 'zod';
import { loadConfig } from '../config.js';
import { hashPassword } from '../auth/password.js';
import { OnboardingCase } from '../domain/case.js';
import { openDb } from './db.js';
import { Repositories } from './repositories.js';

// Synthetic demo credentials only. Listed in the README.
export const DEMO_USER = { username: 'demo', password: 'demo-password', roles: ['ANALYST', 'REVIEWER'] } as const;

export function seedDatabase(repos: Repositories): { casesInserted: number } {
  const cases = z
    .array(OnboardingCase)
    .parse(JSON.parse(readFileSync(new URL('../../data/sample-cases.json', import.meta.url), 'utf8')));
  let casesInserted = 0;
  for (const c of cases) {
    if (!repos.caseReferenceExists(c.reference)) {
      repos.insertCase(c);
      casesInserted += 1;
    }
  }
  repos.insertUser(DEMO_USER.username, hashPassword(DEMO_USER.password), [...DEMO_USER.roles]);
  return { casesInserted };
}

// Run directly via "npm run seed".
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const config = loadConfig();
  const db = openDb(config.DATABASE_PATH);
  const { casesInserted } = seedDatabase(new Repositories(db));
  console.log('Seeded ' + casesInserted + ' cases and user "' + DEMO_USER.username + '" into ' + config.DATABASE_PATH);
}
