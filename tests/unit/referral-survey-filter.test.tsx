import { fireEvent, render, screen } from '@testing-library/react';
import { Filters } from '@/components/forms/referral-filters';

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/referrals',
  useSearchParams: () => new URLSearchParams('surveyStatus=unsent&status=Closed&page=4'),
}));
jest.mock('swr', () => ({ __esModule: true, default: () => ({}) }));

const coverage = {
  eligible: 8, sent: 3, partial: 1, awaiting: 1, completed: 1, skipped: 1, unsent: 4,
};

it('reports coverage across statuses and resets pagination when switching survey filters', () => {
  render(<Filters mode="admin" showSurveys surveyCoverage={coverage} />);
  const filter = screen.getByRole('combobox', { name: 'Survey status' });
  expect(filter).toHaveValue('unsent');
  expect(screen.getByText('Survey coverage 37.5%')).toBeInTheDocument();
  expect(screen.getByText(/3 of 8 eligible transactions/)).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Not sent (4)' })).toBeInTheDocument();
  fireEvent.change(filter, { target: { value: 'partial' } });
  expect(mockReplace).toHaveBeenCalledWith('/referrals?surveyStatus=partial&status=Closed', { scroll: false });
  fireEvent.change(filter, { target: { value: '' } });
  expect(mockReplace).toHaveBeenCalledWith('/referrals?status=Closed', { scroll: false });
});

it('keeps survey information off shared manager and viewer table layouts', () => {
  render(<Filters mode="admin" showSurveys={false} />);
  expect(screen.queryByRole('combobox', { name: 'Survey status' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Survey coverage/)).not.toBeInTheDocument();
});
