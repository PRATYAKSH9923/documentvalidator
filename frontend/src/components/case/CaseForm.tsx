import { useState } from 'react';
import { useFieldArray, useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { DocumentType, OnboardingCase } from '@dv/shared';
import { ApiError } from '../../api/client';
import { buildSampleCase } from '../../lib/sampleCase';
import { titleCase } from '../../lib/format';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field, inputClass } from '../ui/Field';

/** Empty inputs mean "not provided": turn '' and NaN into undefined so optional fields validate. */
function stripEmpty(value: unknown): unknown {
  if (value === '' || (typeof value === 'number' && Number.isNaN(value))) return undefined;
  if (Array.isArray(value)) return value.map(stripEmpty);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripEmpty(v)]));
  }
  return value;
}

const baseResolver = zodResolver(OnboardingCase);
const resolver: Resolver<OnboardingCase> = (values, context, options) => baseResolver(stripEmpty(values) as OnboardingCase, context, options);

const EMPTY: OnboardingCase = {
  reference: '',
  customerProfile: { fullName: '', dateOfBirth: '', nationality: '', customerType: 'INDIVIDUAL' },
  identity: { documentType: 'PASSPORT', documentNumber: '', nameOnDocument: '', dobOnDocument: '', expiryDate: '', issuingCountry: '' },
  address: { line1: '', city: '', postcode: '', country: '', residencySinceYear: Number.NaN },
  employment: { status: 'EMPLOYED', occupation: '', annualIncome: Number.NaN, sourceOfFunds: '' },
  documents: [],
  riskIndicators: { pepFlag: false, sanctionsHit: false, adverseMedia: false, highRiskCountry: false, expectedMonthlyVolume: 0, cashIntensive: false },
};

function flatten(errors: FieldErrors, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(errors)) {
    if (!value || typeof value !== 'object') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const message = (value as { message?: unknown }).message;
    if (typeof message === 'string') out[path] = message;
    else Object.assign(out, flatten(value as FieldErrors, path));
  }
  return out;
}

interface Props {
  onSubmit: (value: OnboardingCase) => Promise<void> | void;
  submitting: boolean;
}

export function CaseForm({ onSubmit, submitting }: Props) {
  const form = useForm<OnboardingCase>({ resolver, defaultValues: EMPTY });
  const { register, control, handleSubmit, reset, setError, formState } = form;
  const docs = useFieldArray({ control, name: 'documents' });
  const [formError, setFormError] = useState<string | null>(null);
  const errs = flatten(formState.errors);
  const e = (path: string): string | undefined => errs[path];
  const num = { valueAsNumber: true } as const;

  async function submit(value: OnboardingCase) {
    setFormError(null);
    try {
      await onSubmit(value);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && Array.isArray(err.details)) {
        for (const issue of err.details as Array<{ path?: Array<string | number>; message?: string }>) {
          if (issue.path && issue.path.length > 0) {
            setError(issue.path.join('.') as 'reference', { type: 'server', message: issue.message ?? 'Invalid' });
          }
        }
        setFormError(err.message);
      } else {
        setFormError(err instanceof ApiError ? err.message : 'Could not create the case');
      }
    }
  }

  const text = (name: string, label: string, type = 'text', opts: object = {}) => (
    <Field label={label} name={name} error={e(name)}>
      <input className={inputClass} type={type} data-testid={`field-${name}`} {...register(name as 'reference', opts)} />
    </Field>
  );

  return (
    <form onSubmit={(ev) => void handleSubmit(submit)(ev)} className="space-y-4" data-testid="case-form" noValidate>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => reset(buildSampleCase())} data-testid="fill-sample">
          Fill with sample data
        </Button>
      </div>

      <Card title="Case">{text('reference', 'Reference')}</Card>

      <Card title="Customer profile">
        <div className="grid gap-3 sm:grid-cols-2">
          {text('customerProfile.fullName', 'Full name')}
          {text('customerProfile.dateOfBirth', 'Date of birth (YYYY-MM-DD)')}
          {text('customerProfile.nationality', 'Nationality (2-letter code)')}
          <Field label="Customer type" name="customerProfile.customerType" error={e('customerProfile.customerType')}>
            <select className={inputClass} {...register('customerProfile.customerType')}>
              <option value="INDIVIDUAL">Individual</option>
              <option value="BUSINESS">Business</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Identity">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Document type" name="identity.documentType" error={e('identity.documentType')}>
            <select className={inputClass} {...register('identity.documentType')}>
              <option value="PASSPORT">Passport</option>
              <option value="NATIONAL_ID">National ID</option>
            </select>
          </Field>
          {text('identity.documentNumber', 'Document number')}
          {text('identity.nameOnDocument', 'Name on document')}
          {text('identity.dobOnDocument', 'DOB on document (YYYY-MM-DD)')}
          {text('identity.expiryDate', 'Expiry date (YYYY-MM-DD)')}
          {text('identity.issuingCountry', 'Issuing country (2-letter code)')}
        </div>
      </Card>

      <Card title="Address">
        <div className="grid gap-3 sm:grid-cols-2">
          {text('address.line1', 'Address line 1')}
          {text('address.city', 'City')}
          {text('address.postcode', 'Postcode')}
          {text('address.country', 'Country (2-letter code)')}
          {text('address.residencySinceYear', 'Resident since (year)', 'number', num)}
        </div>
      </Card>

      <Card title="Employment / company">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status" name="employment.status" error={e('employment.status')}>
            <select className={inputClass} {...register('employment.status')}>
              {['EMPLOYED', 'SELF_EMPLOYED', 'RETIRED', 'STUDENT', 'UNEMPLOYED'].map((s) => (
                <option key={s} value={s}>
                  {titleCase(s)}
                </option>
              ))}
            </select>
          </Field>
          {text('employment.employerName', 'Employer (optional)')}
          {text('employment.companyName', 'Company (optional)')}
          {text('employment.occupation', 'Occupation')}
          {text('employment.annualIncome', 'Annual income', 'number', num)}
          {text('employment.sourceOfFunds', 'Source of funds')}
        </div>
      </Card>

      <Card
        title="Supporting documents"
        actions={
          <Button variant="secondary" onClick={() => docs.append({ type: 'PASSPORT', provided: true })} data-testid="add-document">
            Add document
          </Button>
        }
      >
        {docs.fields.length === 0 && <p className="text-sm text-gray-500">No documents added.</p>}
        <div className="space-y-3">
          {docs.fields.map((f, i) => (
            <div key={f.id} className="grid items-end gap-2 rounded border border-gray-200 p-2 sm:grid-cols-6" data-testid="document-row">
              <Field label="Type" name={`documents.${i}.type`}>
                <select className={inputClass} {...register(`documents.${i}.type`)}>
                  {DocumentType.options.map((t) => (
                    <option key={t} value={t}>
                      {titleCase(t)}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" {...register(`documents.${i}.provided`)} /> Provided
              </label>
              <Field label="Issued" name={`documents.${i}.issuedDate`} error={e(`documents.${i}.issuedDate`)}>
                <input className={inputClass} placeholder="YYYY-MM-DD" {...register(`documents.${i}.issuedDate`)} />
              </Field>
              <Field label="Expiry" name={`documents.${i}.expiryDate`} error={e(`documents.${i}.expiryDate`)}>
                <input className={inputClass} placeholder="YYYY-MM-DD" {...register(`documents.${i}.expiryDate`)} />
              </Field>
              <Field label="Name on document" name={`documents.${i}.extractedName`}>
                <input className={inputClass} {...register(`documents.${i}.extractedName`)} />
              </Field>
              <Button variant="secondary" onClick={() => docs.remove(i)} data-testid="remove-document">
                Remove
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Risk indicators">
        <div className="grid gap-3 sm:grid-cols-3">
          {(['pepFlag', 'sanctionsHit', 'adverseMedia', 'highRiskCountry', 'cashIntensive'] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" data-testid={`field-riskIndicators.${k}`} {...register(`riskIndicators.${k}`)} /> {titleCase(k.replace(/([A-Z])/g, '_$1'))}
            </label>
          ))}
          {text('riskIndicators.expectedMonthlyVolume', 'Expected monthly volume', 'number', num)}
        </div>
      </Card>

      {formError && (
        <p role="alert" data-testid="form-error" className="text-sm text-red-600">
          {formError}
        </p>
      )}
      <Button type="submit" disabled={submitting} data-testid="submit-case">
        {submitting ? 'Creating…' : 'Create case'}
      </Button>
    </form>
  );
}
