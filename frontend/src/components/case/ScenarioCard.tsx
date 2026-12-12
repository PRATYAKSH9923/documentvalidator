import type { AgentName } from '@dv/shared';
import { SIMULATABLE_AGENTS, type Scenario } from '../../lib/scenarios';
import { titleCase } from '../../lib/format';
import { Button } from '../ui/Button';
import { inputClass } from '../ui/Field';

interface Props {
  scenario: Scenario;
  agent: AgentName;
  onAgentChange: (agent: AgentName) => void;
  onRun: () => void;
  disabled: boolean;
}

export function ScenarioCard({ scenario, agent, onAgentChange, onRun, disabled }: Props) {
  return (
    <div className="flex flex-col justify-between rounded-md border border-gray-200 p-3" data-testid={`scenario-${scenario.id}`}>
      <div>
        <h3 className="text-sm font-semibold">{scenario.title}</h3>
        <p className="mt-1 text-xs text-gray-600">{scenario.description}</p>
        {scenario.pickAgent && (
          <select
            aria-label={`Agent for ${scenario.title}`}
            className={`${inputClass} mt-2`}
            value={agent}
            onChange={(e) => onAgentChange(e.target.value as AgentName)}
            data-testid={`agent-picker-${scenario.id}`}
          >
            {SIMULATABLE_AGENTS.map((a) => (
              <option key={a} value={a}>
                {titleCase(a)}
              </option>
            ))}
          </select>
        )}
      </div>
      <Button className="mt-3" onClick={onRun} disabled={disabled} data-testid={`run-${scenario.id}`}>
        Run
      </Button>
    </div>
  );
}
