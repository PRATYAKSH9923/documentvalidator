import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCase, useCaseRuns, useStartRun } from '../api/queries';
import { CaseSections } from '../components/case/CaseSections';
import { RunHistory } from '../components/case/RunHistory';
import { StartReviewPanel } from '../components/case/StartReviewPanel';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QueryBoundary } from '../components/ui/QueryBoundary';
import { UploadDialog } from '../components/upload/UploadDialog';
import { titleCase } from '../lib/format';
import { Badge } from '../components/ui/Badge';

export function CaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const caseQuery = useCase(id);
  const runsQuery = useCaseRuns(id);
  const start = useStartRun(id);
  const [attaching, setAttaching] = useState(false);

  return (
    <div className="space-y-4" data-testid="case-detail-page">
      <Link to="/cases" className="text-sm text-indigo-600 hover:underline">
        ← All cases
      </Link>
      <QueryBoundary query={caseQuery}>
        {(data) => (
          <>
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-semibold" data-testid="case-title">
                {data.case.reference} <Badge>{titleCase(data.case.onboardingStatus)}</Badge>
              </h1>
              <Button variant="secondary" onClick={() => setAttaching(true)} data-testid="attach-document">
                Attach document
              </Button>
            </div>
            <CaseSections data={data} />
            {attaching && <UploadDialog purpose="SUPPORTING_DOCUMENT" caseId={id} onClose={() => setAttaching(false)} />}
          </>
        )}
      </QueryBoundary>
      <StartReviewPanel
        starting={start.isPending}
        error={start.error?.message ?? null}
        onStart={(body) => start.mutate(body, { onSuccess: (runId) => navigate(`/runs/${runId}`) })}
      />
      <Card title="Run history">
        <QueryBoundary query={runsQuery}>{(data) => <RunHistory runs={data.runs} />}</QueryBoundary>
      </Card>
    </div>
  );
}
