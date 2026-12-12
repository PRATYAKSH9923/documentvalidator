import type { ApiErrorBody } from '@dv/shared';
import { clearSession, loadSession, notifyUnauthorized } from '../auth/session';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** JSON-serialisable body. */
  json?: unknown;
  /** Raw body, e.g. an upload chunk. */
  raw?: Blob | ArrayBuffer;
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const err = (value as Record<string, unknown>)['error'];
  return typeof err === 'object' && err !== null && typeof (err as Record<string, unknown>)['message'] === 'string';
}

/** The only place that knows how to reach the server. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = loadSession()?.token;
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (options.raw !== undefined) {
    headers['Content-Type'] = 'application/octet-stream';
    body = options.raw instanceof Blob ? options.raw : new Blob([options.raw]);
  } else if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  }

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined) params.set(k, v);
  const qs = params.toString();
  const url = `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;

  let res: Response;
  try {
    res = await fetch(url, { method: options.method ?? 'GET', headers, body, signal: options.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
  }

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch {
    parsed = undefined;
  }
  // A 401 on a request that carried a token means the session is gone; a 401 on login is just a bad password.
  if (res.status === 401 && token) {
    clearSession();
    notifyUnauthorized();
  }
  if (isErrorBody(parsed)) {
    throw new ApiError(res.status, parsed.error.code, parsed.error.message, parsed.error.details);
  }
  throw new ApiError(res.status, 'HTTP_ERROR', `Request failed with status ${res.status}`);
}
