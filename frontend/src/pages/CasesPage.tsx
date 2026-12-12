import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCases } from '../api/queries';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/ErrorState';
import { QueryBoundary } from '../components/ui/QueryBoundary';
import { UploadDialog } from '../components/upload/UploadDialog';
import { titleCase } from '../lib/format';
import { runStatusLabel, runStatusTone } from '../lib/runStatus';

export function CasesPage() {
  const query = useCases();
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);

  return (
    <Card
      title="Onboarding cases"
      testId="cases-page"
      actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setUploading(true)} data-testid="upload-case">
            Upload case
          </Button>
          <Button onClick={() => navigate('/cases/new')} data-testid="new-case">
            New case
          </Button>
        </div>
      }
    >
      <QueryBoundary query={query}>
        {(data) =>
          data.cases.length === 0 ? (
            <EmptyState message="No cases yet. Create or upload one." />
          ) : (
            <table className="w-full text-left text-sm" data-testid="cases-table">
              <thead className="border-b text-xs uppercase text-gray-500">
                <tr>
                  <th className="py-2">Reference</th>
                  <th>Customer</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Last run</th>
                </tr>
              </thead>
              <tbody>
                {data.cases.map((c) => (
                  <tr key={c.id} className="border-b last:border-0" data-testid="case-row">
                    <td className="py-2">
                      <Link className="font-medium text-indigo-600 hover:underline" to={`/cases/${c.id}`} data-testid="case-link">
                        {c.reference}
                      </Link>
                      {c.scenario && <div className="text-xs text-gray-500">{c.scenario}</div>}
                    </td>
                    <td>{c.customerName}</td>
                    <td>{titleCase(c.customerType)}</td>
                    <td>
                      <Badge>{titleCase(c.onboardingStatus)}</Badge>
                    </td>
                    <td>
                      {c.latestRun ? (
                        <Link to={`/runs/${c.latestRun.id}`}>
                          <Badge tone={runStatusTone(c.latestRun.status)}>{runStatusLabel(c.latestRun.status)}</Badge>
                        </Link>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </QueryBoundary>
      {uploading && <UploadDialog purpose="CASE_JSON" onClose={() => setUploading(false)} />}
    </Card>
  );
}

