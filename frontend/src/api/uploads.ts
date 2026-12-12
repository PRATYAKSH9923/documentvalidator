import type {
  CompleteUploadResponse,
  InitUploadRequest,
  InitUploadResponse,
  UploadConfigResponse,
  UploadPurpose,
  UploadStatusResponse,
} from '@dv/shared';
import { ApiError, request } from './client';

export type UploadPhase = 'hashing' | 'uploading' | 'verifying' | 'done';

export interface UploadOptions {
  purpose: UploadPurpose;
  caseId?: string;
  onProgress?: (phase: UploadPhase, fraction: number) => void;
  signal?: AbortSignal;
}

export class ChunkUploadError extends Error {
  constructor(
    public readonly chunkIndex: number,
    public readonly reason: unknown,
  ) {
    super(`Chunk ${chunkIndex} failed after ${MAX_CHUNK_RETRIES} attempts`);
    this.name = 'ChunkUploadError';
  }
}

const MAX_CHUNK_RETRIES = 3;
const CONCURRENCY = 3;

function readBytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await readBytes(blob));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Chunked upload. Keeps the server-issued upload id so a retry after a failure
 * asks the server which chunks arrived and sends only the missing ones.
 */
export class ChunkedUpload {
  private uploadId: string | undefined;
  private chunkSize = 0;
  private sha256: string | undefined;
  private done = new Set<number>();
  private lastFraction = 0;

  constructor(
    private readonly file: File,
    private readonly options: UploadOptions,
  ) {}

  private progress(phase: UploadPhase, fraction: number): void {
    // Progress never goes backwards, even across a retry.
    this.lastFraction = Math.max(this.lastFraction, fraction);
    this.options.onProgress?.(phase, phase === 'done' ? 1 : this.lastFraction);
  }

  async run(): Promise<CompleteUploadResponse> {
    const { signal } = this.options;
    if (!this.uploadId) await this.init();
    else await this.syncWithServer();

    const total = this.totalChunks();
    const pending = Array.from({ length: total }, (_, i) => i).filter((i) => !this.done.has(i));
    this.progress('uploading', this.done.size / total);

    let next = 0;
    let failure: unknown;
    const worker = async (): Promise<void> => {
      while (failure === undefined && next < pending.length) {
        if (signal?.aborted) return;
        const index = pending[next++] as number;
        try {
          await this.sendChunk(index);
          this.done.add(index);
          this.progress('uploading', this.done.size / total);
        } catch (e) {
          failure ??= e;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));
    if (failure !== undefined) throw failure;
    signal?.throwIfAborted();

    this.progress('verifying', this.lastFraction);
    const result = await request<CompleteUploadResponse>(`/api/uploads/${this.uploadId}/complete`, { method: 'POST', signal });
    this.progress('done', 1);
    return result;
  }

  private totalChunks(): number {
    return Math.max(1, Math.ceil(this.file.size / this.chunkSize));
  }

  private async init(): Promise<void> {
    const { signal, purpose, caseId } = this.options;
    this.progress('hashing', 0);
    this.sha256 = await sha256Hex(this.file);
    signal?.throwIfAborted();
    const config = await request<UploadConfigResponse>('/api/uploads/config', { signal });
    this.chunkSize = config.chunkSize;
    const body: InitUploadRequest = {
      fileName: this.file.name,
      totalSize: this.file.size,
      totalChunks: this.totalChunks(),
      sha256: this.sha256,
      purpose,
      ...(caseId ? { caseId } : {}),
    };
    const res = await request<InitUploadResponse>('/api/uploads', { method: 'POST', json: body, signal });
    this.uploadId = res.uploadId;
    this.chunkSize = res.chunkSize;
  }

  private async syncWithServer(): Promise<void> {
    const status = await request<UploadStatusResponse>(`/api/uploads/${this.uploadId}`, { signal: this.options.signal });
    this.done = new Set(status.receivedChunks);
  }

  private async sendChunk(index: number): Promise<void> {
    const start = index * this.chunkSize;
    const blob = this.file.slice(start, Math.min(start + this.chunkSize, this.file.size));
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt += 1) {
      this.options.signal?.throwIfAborted();
      try {
        await request(`/api/uploads/${this.uploadId}/chunks/${index}`, { method: 'PUT', raw: blob, signal: this.options.signal });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') throw e;
        // A 4xx is a client error that retrying cannot fix.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
        lastError = e;
      }
    }
    throw new ChunkUploadError(index, lastError);
  }
}

export function uploadFile(file: File, options: UploadOptions): Promise<CompleteUploadResponse> {
  return new ChunkedUpload(file, options).run();
}
