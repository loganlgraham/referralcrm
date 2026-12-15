import { fireEvent, render, screen, within } from '@testing-library/react';
import useSWR from 'swr';
import { useSearchParams } from 'next/navigation';

import { FeedbackDashboard } from '@/components/feedback/feedback-dashboard';
import {
  individualInsights,
  programInsights,
  relationshipInsights,
  type FeedbackResponse,
} from '@/lib/feedback-insights';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));
jest.mock('swr', () => ({ __esModule: true, default: jest.fn() }));

const sample: FeedbackResponse = {
  id: 'sample',
  referralId: 'test',
  dealId: 'one',
  role: 'agent',
  respondent: 'Sarah',
  agent: { id: 'A', name: 'Sarah' },
  mc: { id: 'B', name: 'Chris' },
  submittedAt: '2026-01-02T12:00:00.000Z',
  agentScore: null,
  mcScore: 10,
  companyScore: null,
  feedback: 'Introduction was delayed.',
  willingness: 'yes',
};
const rows: FeedbackResponse[] = [
  sample,
  {
    ...sample,
    id: 'second',
    role: 'mc',
    respondent: 'Chris',
    agentScore: 9,
    mcScore: null,
    feedback: 'Great teamwork.',
  },
  {
    ...sample,
    id: 'third',
    role: 'client',
    respondent: 'Taylor',
    agentScore: 5,
    mcScore: null,
    willingness: null,
    feedback: 'I had to upload everything twice.',
  },
];
const report = {
  aiEnabled: false,
  sent: 4,
  returned: 3,
  responses: rows,
  program: programInsights(rows, []),
  people: individualInsights(rows),
  relationships: relationshipInsights(rows, []),
};
beforeEach(() => {
  (useSWR as jest.Mock).mockReturnValue({ data: report });
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
});
describe('Feedback dashboard', () => {
  it('finds little or no contact by agent, side and response without counting it as a comment', () => {
    const client: FeedbackResponse = {
      ...rows[2],
      agent: { id: 'A', name: 'Sarah', side: 'buy', notUsed: true, limitedContact: true },
      otherAgent: { id: 'C', name: 'Lee', side: 'sell', notUsed: true, limitedContact: true },
      agentScore: null,
      feedback: '',
    };
    const responses = [client, sample];
    (useSWR as jest.Mock).mockReturnValue({
      data: {
        ...report,
        responses,
        people: individualInsights(responses),
        program: programInsights(responses, []),
      },
    });
    render(<FeedbackDashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'Little or no contact with an agent · 1 response' }));
    const modal = within(screen.getByRole('dialog'));
    expect(modal.getByText('Choosing an agent · Sarah · Purchase')).toBeVisible();
    expect(modal.getByText('Choosing an agent · Lee · Sale')).toBeVisible();
    expect(modal.queryByText(sample.feedback)).not.toBeInTheDocument();
    fireEvent.click(modal.getByLabelText('Close'));
    fireEvent.click(screen.getByRole('tab', { name: 'Individual NPS' }));
    expect(screen.queryByRole('button', { name: 'View comments for Lee' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Little or no contact with Lee' }));
    const profile = within(screen.getByRole('dialog'));
    expect(profile.getByText('Taylor')).toBeVisible();
    fireEvent.click(profile.getByLabelText('Close'));
    fireEvent.click(screen.getByRole('tab', { name: 'All feedback' }));
    fireEvent.change(screen.getByLabelText('Search responses'), {
      target: { value: 'little or no contact' },
    });
    expect(screen.getAllByText('Little or no contact')).toHaveLength(2);
    expect(screen.queryByText(sample.feedback)).not.toBeInTheDocument();
  });

  it('shows the listing agent profile, skipped ratings and comments about choosing another agent', () => {
    const client: FeedbackResponse = {
      ...rows[2],
      agent: { id: 'A', name: 'Sarah', side: 'buy', skipped: true },
      agentScore: null,
      otherAgent: { id: 'C', name: 'Taylor Agent', side: 'sell', notUsed: true },
      otherAgentFeedback: 'We already had a listing agreement.',
      feedback: '',
    };
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('agentId=C'));
    (useSWR as jest.Mock).mockReturnValue({
      data: {
        ...report,
        responses: [client],
        people: individualInsights([client]),
        program: programInsights([client], []),
      },
    });
    render(<FeedbackDashboard />);
    expect(screen.getByText('Taylor Agent', { selector: 'p' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /overall NPS/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View comments for Taylor Agent' }));
    const modal = within(screen.getByRole('dialog'));
    expect(modal.getByText('Choosing an agent · Taylor Agent · Sale')).toBeVisible();
    expect(modal.getByText('Sarah · Purchase · Rating skipped')).toBeVisible();
    expect(modal.getByText('We already had a listing agreement.')).toBeVisible();
    fireEvent.click(modal.getByLabelText('Close'));
    fireEvent.click(screen.getByRole('tab', { name: 'Program' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choosing an agent review 1' }));
    expect(within(screen.getByRole('dialog')).getByText('We already had a listing agreement.')).toBeVisible();
  });

  it('drafts a local plan from unique transactions, including isolated cases and matching sources', () => {
    const responses = [
      ...rows,
      { ...sample, id: 'duplicate' },
      { ...sample, id: 'other', dealId: 'two' },
      { ...sample, id: 'third-deal', dealId: 'three', feedback: 'Great teamwork.' },
    ];
    (useSWR as jest.Mock).mockReturnValue({
      data: { ...report, responses, program: programInsights(responses, []) },
    });
    render(<FeedbackDashboard />);
    expect(screen.queryByRole('region', { name: 'Local action plan' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Draft action plan' }));
    const plan = within(screen.getByRole('region', { name: 'Local action plan' }));
    expect(plan.getByText('Recurring')).toBeInTheDocument();
    expect(plan.getByText('2 of 3 transactions (66.7%)')).toBeInTheDocument();
    expect(plan.getByText('Isolated')).toBeInTheDocument();
    expect(plan.getByText('1 of 3 transactions (33.3%)')).toBeInTheDocument();
    expect(plan.getByText(/expected call time/)).toBeInTheDocument();
    expect(plan.getByText(/next 90 days/)).toBeInTheDocument();
    fireEvent.click(plan.getByRole('button', { name: 'Review First contact sources' }));
    expect(within(screen.getByRole('dialog')).getAllByText(sample.feedback)).toHaveLength(3);
    fireEvent.click(screen.getByLabelText('Close'));
    fireEvent.click(screen.getByRole('button', { name: 'Hide action plan' }));
    expect(screen.queryByRole('region', { name: 'Local action plan' })).not.toBeInTheDocument();
  });

  it('resets filters and the active tab when leaving an agent pairing or referral deep link', () => {
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('agentId=A&view=relationships'));
    const { rerender } = render(<FeedbackDashboard />);
    expect(screen.getByRole('tab', { name: 'Agent & MC pairs' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Response dates')).toHaveValue('all');
    fireEvent.change(screen.getByLabelText('Respondent'), { target: { value: 'agent' } });
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('referralId=R&outcome=unsuccessful'));
    rerender(<FeedbackDashboard />);
    expect(screen.getByRole('tab', { name: 'All feedback' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Outcome')).toHaveValue('unsuccessful');
    expect(screen.getByLabelText('Respondent')).toHaveValue('all');
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
    rerender(<FeedbackDashboard />);
    expect(screen.getByRole('tab', { name: 'Program' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Response dates')).toHaveValue('90');
    expect(screen.getByLabelText('Outcome')).toHaveValue('closed');
    expect(screen.queryByRole('link', { name: 'All referrals' })).not.toBeInTheDocument();
  });

  it('links the coverage list and drills down to only the relevant source responses', () => {
    render(<FeedbackDashboard />);
    expect(screen.getByRole('link', { name: 'Survey coverage' })).toHaveAttribute(
      'href',
      '/referrals?surveyStatus=eligible',
    );
    expect(screen.getByText(/AI review is off/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'First contact concern 1' }));
    const modal = within(screen.getByRole('dialog'));
    expect(modal.getByText(sample.feedback)).toBeInTheDocument();
    expect(modal.queryByText('Great teamwork.')).not.toBeInTheDocument();
    expect(modal.getByRole('link', { name: 'View referral' })).toHaveAttribute('href', '/referrals/test');
    fireEvent.click(modal.getByLabelText('Close'));
    fireEvent.click(screen.getByRole('tab', { name: 'Agent & MC pairs' }));
    expect(screen.getByText('Reach out')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reach out' }));
    expect(within(screen.getByRole('dialog')).getByText('Great teamwork.')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/Agent -100.0 · MC —/)).toBeInTheDocument();
  });

  it('shows scoped score history and excludes the closing-only tabs on unsuccessful transactions', () => {
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('agentId=A'));
    render(<FeedbackDashboard />);
    expect(screen.getByRole('tab', { name: 'Individual NPS' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Response dates')).toHaveValue('all');
    expect(screen.getByRole('button', { name: 'Sarah overall NPS -40.0' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sarah client NPS -100.0' }));
    const modal = within(screen.getByRole('dialog'));
    expect(modal.getByText(rows[2].feedback)).toBeInTheDocument();
    expect(modal.queryByText('Great teamwork.')).not.toBeInTheDocument();
    fireEvent.click(modal.getByLabelText('Close'));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'unsuccessful' } });
    expect(screen.queryByRole('tab', { name: 'Individual NPS' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Agent & MC pairs' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search responses'), { target: { value: 'teamwork' } });
    expect(screen.getByText('Great teamwork.')).toBeInTheDocument();
    expect(screen.queryByText(sample.feedback)).not.toBeInTheDocument();
  });

  it('shows the source comments for a simulated review and requests a plan only on click', async () => {
    const originalFetch = global.fetch;
    (useSWR as jest.Mock).mockReturnValue({ data: { ...report, aiEnabled: true } });
    const provider = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        sampled: 3,
        findings: [
          {
            theme: 'Handoff',
            observation: 'The caller waited.',
            nextStep: 'Set a call time.',
            measure: 'Review wait times.',
            sources: ['sample'],
          },
        ],
      }),
    });
    global.fetch = provider;
    try {
      render(<FeedbackDashboard />);
      expect(provider).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Draft action plan' }));
      expect(await screen.findByText('Review wait times.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Review sources (1)' }));
      expect(within(screen.getByRole('dialog')).getByText(sample.feedback)).toBeInTheDocument();
    } finally {
      global.fetch = originalFetch;
    }
  });
});
