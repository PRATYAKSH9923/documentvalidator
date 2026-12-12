import type { Severity } from '@dv/shared';

const STYLES: Record<Severity, string> = {
  INFO: 'bg-sev-info/10 text-sev-info ring-sev-info/30',
  LOW: 'bg-sev-low/10 text-sev-low ring-sev-low/30',
  MEDIUM: 'bg-sev-medium/10 text-sev-medium ring-sev-medium/30',
  HIGH: 'bg-sev-high/10 text-sev-high ring-sev-high/30',
  CRITICAL: 'bg-sev-critical/10 text-sev-critical ring-sev-critical/30',
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span data-testid="severity-badge" className={`inline-flex rounded px-1.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STYLES[severity]}`}>
      {severity}
    </span>
  );
}
