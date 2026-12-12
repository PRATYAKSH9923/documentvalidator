import type { AgentSummaryDto, ExecutionDto } from '@dv/shared';
import { formatConfidence, formatDuration, titleCase } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { FindingList } from './FindingList';

export const AGENT_GOALS: Record<string, string> = {
  DOCUMENT_COMPLETENESS: 'Check that every required document is present and still valid.',
  IDENTITY_CONSISTENCY: 'Check that name, date of birth and address agree across all sources.',
  RISK_INDICATOR: 'Score the case from its risk indicators (PEP, sanctions, media, geography, volume).',
  RECOMMENDATION: 'Combine the findings into APPROVE, REJECT or REFER with a rationale.',
};

interface Props {
  summary: AgentSummaryDto;
  attempts: ExecutionDto[];
  highlightCode?: string | null;
}

export function AgentCard({ summary, attempts, highlightCode }: Props) {
  const output = summary.output;
  const failed = summary.state === 'FAILED';
  const tone = failed ? 'danger' : summary.state === 'NOT_RUN' ? 'neutral' : output?.status === 'DEGRADED' ? 'warning' : 'success';
  const label = failed ? 'FAILED' : summary.state === 'NOT_RUN' ? 'NOT RUN' : (output?.status ?? 'OK');

  return (
    <Card testId={`agent-${summary.agent}`} title={titleCase(summary.agent)} actions={<Badge tone={tone} testId="agent-status">{label}</Badge>}>
      <p className="text-xs text-gray-500">{AGENT_GOALS[summary.agent]}</p>
      {failed && (
        <p role="alert" data-testid="agent-error" className="mt-2 text-sm text-red-700">
          {summary.error ?? 'The agent produced no valid output.'}
        </p>
      )}
      {output && !failed && (
        <>
          <p className="mt-2 text-sm" data-testid="agent-summary">
            {output.summary}
          </p>
          <p className="mt-1 text-xs text-gray-600" data-testid="agent-confidence">
            Confidence {formatConfidence(output.confidence)}
          </p>
          <div className="mt-3">
            <FindingList findings={output.findings} highlightCode={highlightCode} />
          </div>
        </>
      )}
      {attempts.length > 1 && (
        <details className="mt-3 text-sm" data-testid="attempts">
          <summary className="cursor-pointer text-indigo-600">Attempts ({attempts.length})</summary>
          <ol className="mt-1 space-y-1">
            {attempts.map((a) => (
              <li key={a.id} data-testid="attempt" className="text-xs">
                <strong>#{a.attempt}</strong> {a.status} · {formatDuration(a.durationMs)}
                {a.error && <span className="text-red-700"> — {a.error}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </Card>
  );
}
