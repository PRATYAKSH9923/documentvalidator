import { useState } from 'react';
import type { AgentName, AutonomyMode, StartRunRequest } from '@dv/shared';
import { DEFAULT_SIMULATED_AGENT, SCENARIOS, scenarioToSimulation, type ScenarioId } from '../../lib/scenarios';
import { Card } from '../ui/Card';
import { ScenarioCard } from './ScenarioCard';

const MODES: ReadonlyArray<{ value: AutonomyMode; title: string; text: string }> = [
  { value: 'HUMAN_APPROVAL_REQUIRED', title: 'Human approval required', text: 'Every recommendation waits for a person.' },
  { value: 'EXCEPTION_ONLY', title: 'Human review only on exception', text: 'Clear approvals and rejections are carried out automatically; a person is asked only when something is unclear or failed.' },
];

interface Props {
  onStart: (body: StartRunRequest) => void;
  starting: boolean;
  error?: string | null;
}

export function StartReviewPanel({ onStart, starting, error }: Props) {
  const [mode, setMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [agents, setAgents] = useState<Partial<Record<ScenarioId, AgentName>>>({});

  function run(id: ScenarioId) {
    const simulateFailure = scenarioToSimulation(id, agents[id] ?? DEFAULT_SIMULATED_AGENT);
    onStart({ autonomyMode: mode, ...(simulateFailure ? { simulateFailure } : {}) });
  }

  return (
    <Card title="Start review" testId="start-review">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium text-gray-700">Autonomy mode</legend>
        {MODES.map((m) => (
          <label key={m.value} className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="autonomy" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} data-testid={`mode-${m.value}`} className="mt-1" />
            <span>
              <span className="font-medium">{m.title}</span>
              <span className="block text-xs text-gray-600">{m.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SCENARIOS.map((s) => (
          <ScenarioCard
            key={s.id}
            scenario={s}
            agent={agents[s.id] ?? DEFAULT_SIMULATED_AGENT}
            onAgentChange={(a) => setAgents((prev) => ({ ...prev, [s.id]: a }))}
            onRun={() => run(s.id)}
            disabled={starting}
          />
        ))}
      </div>
      {error && (
        <p role="alert" data-testid="start-error" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </Card>
  );
}
