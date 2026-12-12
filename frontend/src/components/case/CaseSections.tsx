import type { CaseDetailResponse } from '@dv/shared';
import { Card } from '../ui/Card';
import { titleCase } from '../../lib/format';

function Rows({ rows }: { rows: ReadonlyArray<readonly [string, string | number | boolean | undefined]> }) {
  return (
    <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-gray-500">{k}</dt>
          <dd>{v === undefined || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CaseSections({ data }: { data: CaseDetailResponse }) {
  const c = data.case;
  return (
    <div className="grid gap-4 md:grid-cols-2" data-testid="case-sections">
      <Card title="Customer profile" testId="section-profile">
        <Rows rows={[['Name', c.customerProfile.fullName], ['Date of birth', c.customerProfile.dateOfBirth], ['Nationality', c.customerProfile.nationality], ['Type', titleCase(c.customerProfile.customerType)]]} />
      </Card>
      <Card title="Identity" testId="section-identity">
        <Rows rows={[['Document', titleCase(c.identity.documentType)], ['Number', c.identity.documentNumber], ['Name on document', c.identity.nameOnDocument], ['DOB on document', c.identity.dobOnDocument], ['Expiry', c.identity.expiryDate], ['Issuing country', c.identity.issuingCountry]]} />
      </Card>
      <Card title="Address" testId="section-address">
        <Rows rows={[['Line 1', c.address.line1], ['City', c.address.city], ['Postcode', c.address.postcode], ['Country', c.address.country], ['Resident since', c.address.residencySinceYear]]} />
      </Card>
      <Card title="Employment / company" testId="section-employment">
        <Rows rows={[['Status', titleCase(c.employment.status)], ['Employer', c.employment.employerName], ['Company', c.employment.companyName], ['Occupation', c.employment.occupation], ['Annual income', c.employment.annualIncome], ['Source of funds', c.employment.sourceOfFunds]]} />
      </Card>
      <Card title="Supporting documents" testId="section-documents">
        <ul className="space-y-1 text-sm">
          {c.documents.map((d, i) => (
            <li key={`${d.type}-${i}`} className="flex items-center justify-between">
              <span>{titleCase(d.type)}</span>
              <span className={d.provided ? 'text-green-700' : 'text-red-600'}>{d.provided ? 'Provided' : 'Missing'}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-3 text-xs font-semibold uppercase text-gray-500">Uploaded files</h3>
        {data.files.length === 0 ? (
          <p className="text-sm text-gray-500">None</p>
        ) : (
          <ul className="text-sm" data-testid="file-list">
            {data.files.map((f) => (
              <li key={f.id} data-testid="file-item">
                {f.fileName}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Risk indicators" testId="section-risk">
        <Rows rows={[['PEP', c.riskIndicators.pepFlag], ['Sanctions hit', c.riskIndicators.sanctionsHit], ['Adverse media', c.riskIndicators.adverseMedia], ['High-risk country', c.riskIndicators.highRiskCountry], ['Cash intensive', c.riskIndicators.cashIntensive], ['Expected monthly volume', c.riskIndicators.expectedMonthlyVolume]]} />
      </Card>
    </div>
  );
}
