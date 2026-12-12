import type { AgentSummaryDto, RunDetailResponse } from '@dv/shared';
import { titleCase } from '../../lib/format';

export type NodeState = 'done' | 'degraded' | 'failed' | 'waiting';

const STATE_STYLE: Record<NodeState, string> = {
  done: 'border-green-300 bg-green-50 text-green-800',
  degraded: 'border-amber-300 bg-amber-50 text-amber-800',
  failed: 'border-red-300 bg-red-50 text-red-700',
  waiting: 'border-gray-200 bg-gray-50 text-gray-500',
};

const ANALYSIS_AGENTS = ['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR'];

export function agentNodeState(a: AgentSummaryDto | undefined): NodeState {
  if (!a || a.state === 'NOT_RUN') return 'waiting';
  if (a.state === 'FAILED') return 'failed';
  return a.output?.status === 'DEGRADED' ? 'degraded' : 'done';
}

function Node({ id, label, state, detail }: { id: string; label: string; state: NodeState; detail?: string }) {
  return (
    <div data-testid={`node-${id}`} data-state={state} className={`rounded-md border px-3 py-1.5 text-xs ${STATE_STYLE[state]}`}>
      <div className="font-medium">{label}</div>
      <div>{detail ?? state}</div>
    </div>
  );
}

export function WorkflowStrip({ detail }: { detail: RunDetailResponse }) {
  const analysis = ANALYSIS_AGENTS.map((a) => detail.agents.find((x) => x.agent === a));
  const rec = detail.agents.find((a) => a.agent === 'RECOMMENDATION');
  const recState: NodeState = detail.recommendation ? (agentNodeState(rec) === 'failed' ? 'degraded' : agentNodeState(rec)) : 'waiting';
  const gate = detail.gate;
  const gateState: NodeState = gate ? 'done' : 'waiting';
  const completed = detail.run.status === 'COMPLETED';
  const failed = detail.run.status === 'FAILED';

  const handoff = gate?.outcome === 'AUTO_EXECUTED' ? 'Auto-executed' : 'Human decision';
  const handoffState: NodeState = !gate ? 'waiting' : gate.outcome === 'AUTO_EXECUTED' ? 'done' : detail.humanDecision ? 'done' : 'waiting';

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="workflow-strip">
      <div className="flex flex-col gap-1" data-testid="analysis-lanes">
        {analysis.map((a, i) => (
          <Node key={ANALYSIS_AGENTS[i]} id={ANALYSIS_AGENTS[i] as string} label={titleCase(ANALYSIS_AGENTS[i] as string)} state={agentNodeState(a)} />
        ))}
      </div>
      <span aria-hidden>→</span>
      <Node id="RECOMMENDATION" label="Recommendation" state={recState} />
      <span aria-hidden>→</span>
      <Node id="GATE" label="Policy gate" state={gateState} />
      <span aria-hidden>→</span>
      <Node id="HANDOFF" label={handoff} state={handoffState} detail={gate?.outcome === 'AWAITING_HUMAN' && !detail.humanDecision ? 'waiting for a human' : undefined} />
      <span aria-hidden>→</span>
      <Node id="COMPLETED" label="Completed" state={failed ? 'failed' : completed ? 'done' : 'waiting'} />
    </div>
  );
}
