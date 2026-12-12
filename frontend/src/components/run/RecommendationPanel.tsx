import type { RecommendationDto } from '@dv/shared';
import { formatConfidence } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { DecisionBadge } from '../ui/DecisionBadge';

interface Props {
  recommendation: RecommendationDto | null;
  /** True when the recommendation agent failed and the supervisor substituted a safe REFER. */
  degraded: boolean;
  onSelectCode: (code: string) => void;
}

export function RecommendationPanel({ recommendation, degraded, onSelectCode }: Props) {
  if (!recommendation) {
    return (
      <Card title="AI recommendation" testId="recommendation-panel">
        <p className="text-sm text-gray-500">No recommendation was produced.</p>
      </Card>
    );
  }
  return (
    <Card title="AI recommendation" testId="recommendation-panel" actions={degraded ? <Badge tone="warning" testId="fallback-badge">Fallback</Badge> : undefined}>
      <div className="flex items-center gap-3">
        <DecisionBadge decision={recommendation.decision} testId="recommendation-decision" />
        <span className="text-sm text-gray-600" data-testid="recommendation-confidence">
          Confidence {formatConfidence(recommendation.confidence)}
        </span>
      </div>
      {degraded && <p className="mt-2 text-xs text-amber-800">The recommendation is a conservative fallback because an agent did not complete.</p>}
      <ul className="mt-3 space-y-2 text-sm" data-testid="rationale">
        {recommendation.rationale.map((r, i) => (
          <li key={i}>
            {r.statement}{' '}
            {r.citedFindingCodes.map((code) => (
              <button key={code} type="button" onClick={() => onSelectCode(code)} data-testid="cited-code" className="mr-1 rounded bg-gray-100 px-1 text-xs text-indigo-700 hover:bg-indigo-100">
                {code}
              </button>
            ))}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-gray-500">Proposed action: {recommendation.proposedAction}</p>
    </Card>
  );
}
