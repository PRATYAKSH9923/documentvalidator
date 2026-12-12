import { useState } from 'react';
import type { Decision, HumanDecisionDto, RecommendationDto, RunStatus } from '@dv/shared';
import { formatDateTime } from '../../lib/format';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DecisionBadge } from '../ui/DecisionBadge';
import { inputClass } from '../ui/Field';

interface Props {
  status: RunStatus;
  recommendation: RecommendationDto | null;
  humanDecision: HumanDecisionDto | null;
  onSubmit: (decision: Decision, comment: string) => void;
  submitting: boolean;
  error?: string | null;
}

export function DecisionPanel({ status, recommendation, humanDecision, onSubmit, submitting, error }: Props) {
  const [decision, setDecision] = useState<Decision>(recommendation?.decision ?? 'REFER');
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);

  if (humanDecision) {
    return (
      <Card title="Human decision" testId="decision-panel">
        <div className="space-y-1 text-sm" data-testid="decision-record">
          <p>
            <DecisionBadge decision={humanDecision.decision} testId="human-decision" /> by <strong data-testid="decision-reviewer">{humanDecision.reviewer}</strong> on {formatDateTime(humanDecision.decidedAt)}
          </p>
          {humanDecision.comment && <p>“{humanDecision.comment}”</p>}
          {humanDecision.overrodeAi && (
            <p data-testid="override-record" className="text-amber-800">
              This decision overrode the AI recommendation.
            </p>
          )}
        </div>
      </Card>
    );
  }
  if (status !== 'AWAITING_HUMAN') return null;

  const overriding = recommendation !== null && decision !== recommendation.decision;
  const commentMissing = comment.trim().length === 0;

  return (
    <Card title="Human decision required" testId="decision-panel">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!commentMissing) onSubmit(decision, comment.trim());
        }}
      >
        <div className="flex gap-4 text-sm">
          {(['APPROVE', 'REJECT', 'REFER'] as const).map((d) => (
            <label key={d} className="flex items-center gap-1">
              <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} data-testid={`decision-${d}`} /> {d}
            </label>
          ))}
        </div>
        {overriding && (
          <p data-testid="override-notice" className="rounded bg-amber-50 p-2 text-sm text-amber-900">
            This differs from the AI recommendation ({recommendation?.decision}) and will be recorded as an override.
          </p>
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Comment (required)</span>
          <textarea className={inputClass} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="decision-comment" maxLength={2000} />
        </label>
        {touched && commentMissing && (
          <p role="alert" data-testid="comment-error" className="text-xs text-red-600">
            A comment is required.
          </p>
        )}
        {error && (
          <p role="alert" data-testid="decision-error" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <Button type="submit" disabled={submitting} data-testid="submit-decision">
          {submitting ? 'Submitting…' : 'Submit decision'}
        </Button>
      </form>
    </Card>
  );
}
