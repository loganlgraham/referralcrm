import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DashboardLossCards, type DashboardLossData, type LossView } from '@/components/dashboard/dashboard-loss-cards';

const data: DashboardLossData = {
  terminatedDeals: {
    totalDeals: 1,
    totalLostReferralFeeCents: 123400,
    breakdown: [{ label: 'Financing', value: 1, percentage: 100 }],
    deals: [{
      id: 'deal', reasonLabel: 'Financing', lostReferralFeeCents: 123400,
      mcName: 'Jamie Lee', agentName: 'Ari Smith'
    }]
  },
  lostReferrals: {
    breakdown: [
      { label: 'Not qualified to buy', value: 1, percentage: 50 },
      { label: 'Reason not recorded', value: 1, percentage: 50 }
    ],
    referrals: [
      {
        referralId: 'abc', borrowerName: 'Kelly Hall', reasonLabel: 'Not qualified to buy',
        reasonInferred: true, lostAt: '2026-12-10T02:00:00Z', dateEstimated: false
      },
      {
        referralId: 'xyz', borrowerName: 'Morgan Blake', reasonLabel: 'Reason not recorded',
        reasonInferred: false, lostAt: '2026-12-08T14:00:00Z', dateEstimated: true
      }
    ]
  }
};

function Cards({ lostReferrals = data.lostReferrals }: { lostReferrals?: DashboardLossData['lostReferrals'] }) {
  const [view, setView] = useState<LossView>('terminated');
  return <DashboardLossCards {...data} lostReferrals={lostReferrals} view={view} onViewChange={setView} />;
}

const selectView = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('one switch updates the reason pie and list together, including single-slice pies', () => {
  const { container } = render(<Cards />);
  expect(screen.getByRole('heading', { name: 'Terminated deals by reason' })).toBeInTheDocument();
  expect(container.querySelector('svg circle')).toBeInTheDocument();
  expect(screen.getByRole('list')).toHaveTextContent('$1,234.00');

  selectView('Lost referrals');
  expect(screen.getByRole('button', { name: 'Lost referrals' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('heading', { name: 'Lost referrals by reason' })).toBeInTheDocument();
  expect(screen.queryByText('Financing')).not.toBeInTheDocument();
  const list = within(screen.getByRole('list', { name: 'Lost referrals' }));
  expect(list.getByRole('link', { name: /Kelly Hall/ })).toHaveAttribute('href', '/referrals/abc');
  expect(list.getByText('Not qualified to buy (inferred)')).toBeInTheDocument();
  expect(list.getByText('Dec 9, 2026')).toBeInTheDocument();
  expect(list.getByText('Est. Dec 8, 2026')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Not qualified to buy 1 \(50.0%\)/ }));
  expect(screen.queryByText('Morgan Blake')).not.toBeInTheDocument();
  expect(screen.getByText('Kelly Hall')).toBeInTheDocument();
  selectView('Show all');
  expect(screen.getAllByRole('link')).toHaveLength(2);

  fireEvent.click(container.querySelector('svg path')!);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  selectView('Terminated deals');
  expect(screen.getByRole('list')).toHaveTextContent('Jamie Lee, Ari Smith');
  selectView('Lost referrals');
  expect(screen.getAllByRole('link')).toHaveLength(2);
});

test('an empty Lost view does not show termination details or stale links', () => {
  render(<Cards lostReferrals={{ breakdown: [], referrals: [] }} />);
  selectView('Lost referrals');
  expect(screen.getAllByText('No lost referrals this period.')).toHaveLength(2);
  expect(screen.queryByText(/\$1,234/)).not.toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});
