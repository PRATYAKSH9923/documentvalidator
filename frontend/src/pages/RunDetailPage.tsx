import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useRun, useSubmitDecision } from '../api/queries';
import { ActionPanel } from '../components/run/ActionPanel';
import { AgentCard } from '../components/run/AgentCard';
import { AuditLog } from '../components/run/AuditLog';
import { DecisionPanel } from '../components/run/DecisionPanel';
import { GatePanel } from '../components/run/GatePanel';
import { RecommendationPanel } from '../components/run/RecommendationPanel';
import { WorkflowStrip } from '../components/run/WorkflowStrip';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { QueryBoundary } from '../components/ui/QueryBoundary';
import { formatDuration, titleCase } from '../lib/format';
import { runStatusLabel, runStatusTone } from '../lib/runStatus';

export function RunDetailPage() {
  const { id = '' } = useParams();
  const query = useRun(id);
  const decide = useSubmitDecision(id);
  const [highlight, setHighlight] = useState<string | null>(null);

  function selectCode(code: string) {
    setHighlight(code);
    document.querySelector(`[data-finding-code="${CSS.escape(code)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className="space-y-4" data-testid="run-detail-page">
      <QueryBoundary query={query}>
        {(d) => {
          const total = d.run.endedAt ? new Date(d.run.endedAt).getTime() - new Date(d.run.startedAt).getTime() : null;
          const analysis = d.agents.filter((a) => a.agent !== 'RECOMMENDATION');
          const recAgent = d.agents.find((a) => a.agent === 'RECOMMENDATION');
          return (
            <>
              <Link to={`/cases/${d.run.caseId}`} className="text-sm text-indigo-600 hover:underline">
                ← Case {d.case?.reference}
              </Link>
              <Card testId="run-header">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold" data-testid="run-case-ref">
                      {d.case?.reference}
                    </h1>
                    <p className="text-sm text-gray-600" data-testid="run-mode">
                      {titleCase(d.run.autonomyMode)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={runStatusTone(d.run.status)} testId="run-status">
                      {runStatusLabel(d.run.status)}
                    </Badge>
                    {total !== null && <span className="text-sm text-gray-500">{formatDuration(total)}</span>}
                    <Button variant="secondary" onClick={() => void query.refetch()} disabled={query.isFetching} data-testid="refresh-run">
                      Refresh
                    </Button>
                  </div>
                </div>
              </Card>
              <Card title="Workflow">
                <WorkflowStrip detail={d} />
              </Card>
              <div className="grid gap-4 lg:grid-cols-3" data-testid="agent-cards">
                {analysis.map((a) => (
                  <AgentCard key={a.agent} summary={a} attempts={d.trace.filter((t) => t.agent === a.agent)} highlightCode={highlight} />
                ))}
              </div>
              <RecommendationPanel recommendation={d.recommendation} degraded={recAgent?.state === 'FAILED'} onSelectCode={selectCode} />
              <GatePanel gate={d.gate} />
              <DecisionPanel
                status={d.run.status}
                recommendation={d.recommendation}
                humanDecision={d.humanDecision}
                submitting={decide.isPending}
                error={decide.error?.message ?? null}
                onSubmit={(decision, comment) => decide.mutate({ decision, comment })}
              />
              <ActionPanel action={d.action} />
              <AuditLog runId={id} />
            </>
          );
        }}
      </QueryBoundary>
    </div>
  );
}
