import { useNavigate } from 'react-router-dom';
import type { OnboardingCase } from '@dv/shared';
import { useCreateCase } from '../api/queries';
import { CaseForm } from '../components/case/CaseForm';

export function CreateCasePage() {
  const create = useCreateCase();
  const navigate = useNavigate();

  async function onSubmit(value: OnboardingCase) {
    const created = await create.mutateAsync(value);
    navigate(`/cases/${created.id}`);
  }

  return (
    <div data-testid="create-case-page">
      <h1 className="mb-3 text-xl font-semibold">New case</h1>
      <CaseForm onSubmit={onSubmit} submitting={create.isPending} />
    </div>
  );
}
