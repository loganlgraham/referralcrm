import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SendSurveys } from '@/components/referrals/send-surveys';
import type { SurveyDeal } from '@/lib/survey-invitations';

const originalFetch = global.fetch;
const mockFetch = jest.fn();
beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch;
});
afterEach(() => { global.fetch = originalFetch; });

const deal: SurveyDeal = {
  id: 'payment', label: 'Purchase · Closed', outcome: 'closed', stage: 'closed', version: 'v1',
  clientName: 'Riley Client', mcName: 'Chris MC', agentName: 'Sam Agent', skippedAt: null,
  recipients: (['agent', 'mc', 'client'] as const).map((role) => ({
    role, name: { agent: 'Sam Agent', mc: 'Chris MC', client: 'Riley Client' }[role],
    email: role + '@example.com', sentAt: null, submittedAt: null, sendCount: 0, expired: false,
    sending: false, lastSentTo: null, disabledReason: null, includeAgent: role !== 'agent', includeMc: role !== 'mc',
  })),
};

async function open(deals: SurveyDeal[]) {
  mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ deals }) });
  render(<SendSurveys referralId="ref1" />);
  expect(mockFetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Send surveys' }));
  await screen.findByText(deals[0].label);
}

it('requires a deliberate send and previews and submits only selected questions, recipients and copies', async () => {
  await open([deal]);
  const [agent, mc, client, rateAgent, rateMc] = screen.getAllByRole('checkbox');
  expect(client).toBeChecked();
  fireEvent.click(agent);
  fireEvent.click(mc);
  fireEvent.click(rateAgent);
  fireEvent.click(rateMc);
  expect(screen.getByRole('button', { name: 'Send 1 survey' })).toBeDisabled();
  fireEvent.click(rateMc);
  fireEvent.click(screen.getByText('Add CC'));
  fireEvent.change(screen.getByLabelText('CC for Client'), { target: { value: 'cc@example.com, copy@example.com' } });
  expect(screen.queryByText('Add a note to all selected emails')).toBeNull();
  fireEvent.click(screen.getByText('Preview & edit email'));
  fireEvent.change(screen.getByLabelText('Client email subject'), { target: { value: 'Thank you!' } });
  fireEvent.change(screen.getByLabelText('Client email message'), { target: { value: 'Hi Riley,\n\nHow did it go?' } });
  expect(screen.getByText(/How likely are you to recommend Chris MC/)).toBeVisible();
  expect(screen.queryByText(/How likely are you to recommend Sam Agent/)).toBeNull();
  expect(mockFetch).toHaveBeenCalledTimes(1);
  mockFetch.mockResolvedValueOnce({
    ok: true, json: async () => ({ deals: [deal], results: [{ role: 'client', sent: true, failedCopies: [] }] }),
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send 1 survey' }));
  await screen.findByText('1 survey sent.');
  const [url, options] = mockFetch.mock.calls[1];
  expect(url).toBe('/api/referrals/ref1/surveys');
  expect(options.method).toBe('POST');
  expect(JSON.parse(options.body)).toEqual({
    dealId: deal.id, version: deal.version,
    recipients: [{
      role: 'client', includeMc: true, includeAgent: false, resend: false,
      cc: ['cc@example.com', 'copy@example.com'],
      emailDraft: { subject: 'Thank you!', body: 'Hi Riley,\n\nHow did it go?' },
    }],
  });
  expect(screen.getAllByRole('checkbox').some((entry) => (entry as HTMLInputElement).checked)).toBe(false);
});

it('keeps separate drafts per person and client selection, validates and restores the defaults', async () => {
  await open([deal]);
  screen.getAllByText('Preview & edit email').forEach((entry) => fireEvent.click(entry));
  const agent = screen.getByLabelText('Agent email subject');
  const client = screen.getByLabelText('Client email message');
  const send = screen.getByRole('button', { name: 'Send 3 surveys' });
  fireEvent.change(agent, { target: { value: '   ' } });
  expect(send).toBeDisabled();
  fireEvent.click(screen.getByText('Restore default'));
  expect(send).toBeEnabled();
  fireEvent.change(agent, { target: { value: 'Thanks for your help!' } });
  expect(screen.getByLabelText('MC email subject')).toHaveValue('Congratulations on closing with Riley Client!');
  fireEvent.change(client, { target: { value: 'Rate Sam and Chris' } });
  const [, , , rateAgent] = screen.getAllByRole('checkbox');
  fireEvent.click(rateAgent);
  expect(client).not.toHaveValue('Rate Sam and Chris');
  expect((client as HTMLTextAreaElement).value).not.toContain('Sam');
  fireEvent.click(rateAgent);
  expect(client).toHaveValue('Rate Sam and Chris');
  expect(agent).toHaveValue('Thanks for your help!');
});

it('keeps previously sent and completed invitations unchecked and isolates edits when switching deals', async () => {
  const when = '2026-09-12T19:00:00.000Z';
  const sent: SurveyDeal = {
    ...deal,
    recipients: [
      { ...deal.recipients[0], sentAt: when, submittedAt: when, disabledReason: 'Completed' },
      { ...deal.recipients[2], sentAt: when, includeMc: false },
    ],
  };
  const other = { ...deal, id: 'sell', label: 'Sale · Closed', mcName: null,
    recipients: [{ ...deal.recipients[2], includeMc: false }] };
  await open([sent, other]);
  const [completed, client] = screen.getAllByRole('checkbox');
  expect(completed).toBeDisabled();
  expect(client).not.toBeChecked();
  fireEvent.click(client);
  expect(screen.getByRole('button', { name: 'Resend 1 survey' })).toBeEnabled();
  expect(screen.getByRole('checkbox', { name: /MC · Chris MC/ })).not.toBeChecked();
  fireEvent.click(screen.getByText('Add CC'));
  fireEvent.change(screen.getByLabelText('CC for Client'), { target: { value: 'buyer@example.com' } });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sell' } });
  await waitFor(() => expect(screen.queryByText(/MC · Chris MC/)).toBeNull());
  expect(screen.getByLabelText('CC for Client')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Send 1 survey' })).toBeEnabled();
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

it('previews the client and MC questions for two agents independently', async () => {
  const both: SurveyDeal = {
    ...deal, label: 'Purchase & sale', otherPaymentId: 'sale', agentSide: 'buy',
    otherAgentName: 'Lee Seller', otherAgentSide: 'sell',
    recipients: deal.recipients.slice(1).map((row) => ({ ...row, includeOtherAgent: true })),
  };
  await open([both]);
  screen.getAllByText('Preview & edit email').forEach((item) => fireEvent.click(item));
  expect(screen.getAllByText(/How likely are you to recommend Lee Seller, the listing agent/)).toHaveLength(2);
  expect(screen.getByText(/Would you like to work with Lee Seller/)).toBeVisible();
  const listing = screen.getByRole('checkbox', { name: 'Listing agent · Lee Seller' });
  fireEvent.click(listing);
  expect(screen.getAllByText(/How likely are you to recommend Lee Seller/)).toHaveLength(1);
  expect((screen.getByLabelText('Client email message') as HTMLTextAreaElement).value).not.toContain('Lee Seller');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Buyer’s agent · Sam Agent' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'MC · Chris MC' }));
  expect(screen.getByRole('button', { name: 'Send 2 surveys' })).toBeDisabled();
  fireEvent.click(listing);
  expect(screen.getByRole('button', { name: 'Send 2 surveys' })).toBeEnabled();
  expect((screen.getByLabelText('Client email message') as HTMLTextAreaElement).value).toContain('Lee Seller');
});

it('labels decision questions clearly and previews no NPS for an unused provider', async () => {
  await open([{ ...deal, mcNotUsed: true, recipients: [deal.recipients[2]] }]);
  fireEvent.click(screen.getByText('Preview & edit email'));
  expect(screen.getByText('MC · Chris MC · Feedback only')).toBeVisible();
  expect(screen.getByText(/choosing a lender\? How did your experience with Chris MC shape your decision\?/)).toBeVisible();
  expect(screen.queryByText(/little or no contact/)).toBeNull();
  expect(screen.queryByText(/How likely are you to recommend Chris MC/)).toBeNull();
  expect(screen.getByText(/How likely are you to recommend Sam Agent/)).toBeVisible();
});

it('previews the single contact option only for the agent feedback question', async () => {
  await open([{ ...deal, agentNotUsed: true, recipients: [deal.recipients[2]] }]);
  fireEvent.click(screen.getByText('Preview & edit email'));
  expect(screen.getByText(/How did your experience with Sam Agent shape your decision/)).toBeVisible();
  expect(screen.getByText('I had little or no contact with this agent.')).toBeVisible();
  expect(screen.getByText(/How likely are you to recommend Chris MC/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Agent · Sam Agent · Feedback only' }));
  expect(screen.queryByText(/little or no contact/)).toBeNull();
});
