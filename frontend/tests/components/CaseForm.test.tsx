import { OnboardingCase } from '@dv/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../src/api/client';
import { CaseForm } from '../../src/components/case/CaseForm';

describe('CaseForm', () => {
  it('shows required-field errors and blocks submit', async () => {
    const onSubmit = vi.fn();
    render(<CaseForm onSubmit={onSubmit} submitting={false} />);
    await userEvent.click(screen.getByTestId('submit-case'));
    expect(await screen.findByTestId('error-reference')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('adds and removes document rows', async () => {
    render(<CaseForm onSubmit={vi.fn()} submitting={false} />);
    await userEvent.click(screen.getByTestId('add-document'));
    await userEvent.click(screen.getByTestId('add-document'));
    expect(screen.getAllByTestId('document-row')).toHaveLength(2);
    await userEvent.click(screen.getAllByTestId('remove-document')[0] as HTMLElement);
    expect(screen.getAllByTestId('document-row')).toHaveLength(1);
  });
  it('sample data yields a valid payload that passes the shared schema', async () => {
    const onSubmit = vi.fn();
    render(<CaseForm onSubmit={onSubmit} submitting={false} />);
    await userEvent.click(screen.getByTestId('fill-sample'));
    await userEvent.click(screen.getByTestId('submit-case'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(OnboardingCase.safeParse(onSubmit.mock.calls[0]?.[0]).success).toBe(true);
  });
  it('rejects an invalid date and a negative income', async () => {
    const onSubmit = vi.fn();
    render(<CaseForm onSubmit={onSubmit} submitting={false} />);
    await userEvent.click(screen.getByTestId('fill-sample'));
    await userEvent.clear(screen.getByTestId('field-customerProfile.dateOfBirth'));
    await userEvent.type(screen.getByTestId('field-customerProfile.dateOfBirth'), '21/03/1990');
    await userEvent.clear(screen.getByTestId('field-employment.annualIncome'));
    await userEvent.type(screen.getByTestId('field-employment.annualIncome'), '-5');
    await userEvent.click(screen.getByTestId('submit-case'));
    expect(await screen.findByTestId('error-customerProfile.dateOfBirth')).toBeInTheDocument();
    expect(screen.getByTestId('error-employment.annualIncome')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('shows a server 422 against the form', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(422, 'INVALID_CASE', 'Case does not match', [{ path: ['reference'], message: 'Reference taken' }]));
    render(<CaseForm onSubmit={onSubmit} submitting={false} />);
    await userEvent.click(screen.getByTestId('fill-sample'));
    await userEvent.click(screen.getByTestId('submit-case'));
    expect(await screen.findByTestId('error-reference')).toHaveTextContent('Reference taken');
    expect(screen.getByTestId('form-error')).toBeInTheDocument();
  });
});
