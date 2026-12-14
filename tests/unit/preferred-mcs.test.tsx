import { fireEvent, render, screen } from '@testing-library/react';
import { SWRConfig } from 'swr';

import { ContactAssignment } from '@/components/referrals/contact-assignment';

const originalFetch = global.fetch;
const mockFetch = jest.fn();

beforeEach(() => {
  mockFetch.mockReset().mockImplementation(async (url: string) => ({
    ok: true, json: async () => url.endsWith('/preferred-mcs')
      ? {
          agentId: 'agent-id',
          suggestions: [
            { id: 'lender', name: 'Taylor Chen', deals: 3, agentCount: 3, mcCount: 2, fromAgent: 9.3, fromMc: 10 },
            { id: 'unavailable', name: 'Former MC', deals: 2, agentCount: 2, mcCount: 1, fromAgent: 9, fromMc: 10 },
          ],
        }
      : { items: [{ _id: 'lender', name: 'Taylor Chen', active: true }] },
  }));
  global.fetch = mockFetch;
});
afterEach(() => { global.fetch = originalFetch; });

function mount(preferredMcAgentId: string | null, canAssign = true) {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <ContactAssignment
        referralId="referral"
        type="mc"
        contact={null}
        preferredMcAgentId={preferredMcAgentId}
        canAssign={canAssign}
      />
    </SWRConfig>
  );
}

it('shows available MCs and rating counts while choosing, without preselecting or assigning', async () => {
  mount('agent-id');
  expect(mockFetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Assign'));
  expect(await screen.findByText('Taylor Chen · 3 surveyed closings')).toBeVisible();
  expect(screen.getByText(/Agent rated MC 9.3/)).toHaveTextContent('MC rated agent 10.0/10 (2 ratings)');
  expect(screen.getByRole('link')).toHaveAttribute('href', '/feedback?agentId=agent-id&view=relationships');
  expect(screen.queryByText(/Former MC/)).toBeNull();
  expect(screen.getByRole('combobox')).toHaveValue('');
  expect(screen.getByText('Save')).toBeDisabled();
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it('uses only the existing directory for ordinary referrals', async () => {
  mount(null);
  fireEvent.click(screen.getByText('Assign'));
  expect(await screen.findByText('Taylor Chen')).toBeInTheDocument();
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch.mock.calls[0][0]).toMatch(/^\/api\/lenders\?/);
});

it('does not fetch suggestions for a read-only viewer', () => {
  mount('agent-id', false);
  expect(screen.queryByText('Assign')).toBeNull();
  expect(mockFetch).not.toHaveBeenCalled();
});
