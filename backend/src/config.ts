import 'dotenv/config';
import { z } from 'zod';

const ConfigSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_PATH: z.string().default('./data/app.db'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MAX_ATTEMPTS_PER_AGENT: z.coerce.number().int().min(1).default(3),
  AGENT_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  RETRY_BACKOFF_MS: z.coerce.number().int().min(0).default(200),
  MAX_STEPS: z.coerce.number().int().positive().default(10),
  RUN_DEADLINE_MS: z.coerce.number().int().positive().default(120000),
  AUTO_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.8),
  TOKEN_TTL_MINUTES: z.coerce.number().positive().default(30),
  UPLOAD_DIR: z.string().default('./data/uploads'),
  MAX_CHUNK_BYTES: z.coerce.number().int().positive().default(1_048_576),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(52_428_800),
  UPLOAD_TTL_MINUTES: z.coerce.number().positive().default(60),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return ConfigSchema.parse(env);
}
