import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { UploadPurpose } from '@dv/shared';
import { ApiError } from '../../api/client';
import { ChunkedUpload, ChunkUploadError, type UploadPhase } from '../../api/uploads';
import { keys } from '../../api/queries';
import { formatFileSize } from '../../lib/format';
import { Button } from '../ui/Button';

type State = 'idle' | UploadPhase | 'failed';

interface Props {
  purpose: UploadPurpose;
  caseId?: string;
  onClose: () => void;
}

export function UploadDialog({ purpose, caseId, onClose }: Props) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<State>('idle');
  const [fraction, setFraction] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const uploader = useRef<ChunkedUpload | null>(null);

  async function start(f: File, resume: boolean) {
    setError(null);
    setIssues([]);
    if (!resume || !uploader.current) {
      uploader.current = new ChunkedUpload(f, {
        purpose,
        ...(caseId ? { caseId } : {}),
        onProgress: (phase, frac) => {
          setState(phase);
          setFraction(frac);
        },
      });
    }
    try {
      await uploader.current.run();
      void qc.invalidateQueries({ queryKey: purpose === 'CASE_JSON' ? keys.cases : keys.case(caseId ?? '') });
    } catch (e) {
      setState('failed');
      if (e instanceof ApiError) {
        setError(e.message);
        if (Array.isArray(e.details)) {
          setIssues(
            e.details.map((d: unknown) => {
              const issue = d as { path?: Array<string | number>; message?: string };
              return `${(issue.path ?? []).join('.') || 'file'}: ${issue.message ?? 'invalid'}`;
            }),
          );
        }
        // A rejected file cannot be fixed by retrying; start over with a new selection.
        if (e.status === 422) uploader.current = null;
      } else if (e instanceof ChunkUploadError) {
        setError(`Upload interrupted at chunk ${e.chunkIndex + 1}. Retry sends only the missing chunks.`);
      } else {
        setError('Upload failed');
      }
    }
  }

  const busy = state === 'hashing' || state === 'uploading' || state === 'verifying';
  const canRetry = state === 'failed' && file !== null && uploader.current !== null;
  const accept = purpose === 'CASE_JSON' ? '.json' : '.pdf,.png,.jpg,.jpeg,.txt';

  return (
    <div role="dialog" aria-modal="true" aria-label="Upload" data-testid="upload-dialog" className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md space-y-3 rounded-lg bg-white p-4 shadow-lg">
        <h2 className="text-base font-semibold">{purpose === 'CASE_JSON' ? 'Upload case file (JSON)' : 'Attach supporting document'}</h2>
        <input
          type="file"
          accept={accept}
          disabled={busy}
          data-testid="upload-input"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setState('idle');
            setFraction(0);
            setError(null);
            setIssues([]);
            uploader.current = null;
          }}
        />
        {file && (
          <p className="text-sm text-gray-600" data-testid="upload-file-info">
            {file.name} · {formatFileSize(file.size)}
          </p>
        )}
        {state !== 'idle' && (
          <div>
            <div className="h-2 w-full overflow-hidden rounded bg-gray-200">
              <div className="h-2 bg-indigo-600 transition-all" style={{ width: `${Math.round(fraction * 100)}%` }} data-testid="upload-progress" data-value={Math.round(fraction * 100)} />
            </div>
            <p className="mt-1 text-xs text-gray-600" data-testid="upload-state">
              {state}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" data-testid="upload-error" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {issues.length > 0 && (
          <ul data-testid="upload-issues" className="max-h-32 list-disc overflow-auto pl-5 text-xs text-red-700">
            {issues.map((i, n) => (
              <li key={n}>{i}</li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy} data-testid="upload-close">
            {state === 'done' ? 'Close' : 'Cancel'}
          </Button>
          {canRetry && file && (
            <Button onClick={() => void start(file, true)} data-testid="upload-retry">
              Retry
            </Button>
          )}
          {state !== 'done' && !canRetry && (
            <Button disabled={!file || busy} onClick={() => file && void start(file, false)} data-testid="upload-start">
              Upload
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
