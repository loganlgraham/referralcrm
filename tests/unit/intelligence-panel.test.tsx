import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IntelligencePanel } from '@/components/referrals/intelligence-panel';

const unlinked = { officialScoring: false, access: 'allowed', link: null, activity: { status: 'not_requested' } };

function jsonResponse(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve({
    ok: status < 400,
    status,
    json: async () => body,
  } as Response);
}

describe('intelligence panel', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows the latest verified stage while the activity snapshot is catching up', async () => {
    const stageSync = { state: 'confirmed', stage: 'Showing Homes', at: new Date().toISOString() };
    global.fetch = jest.fn(async () => jsonResponse({
      ...unlinked,
      link: { personId: 38620, participantKey: 'borrower', stageSync },
      activity: { status: 'no_activity', personStage: 'Lead', coverageDetail: null },
    })) as typeof fetch;
    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('Showing Homes')).toBeVisible();
    expect(screen.getByText(/FUB confirmed this stage/)).toBeVisible();
    expect(screen.queryByText('Lead')).toBeNull();
  });

  it('lets an admin reconcile a linked buyer and refreshes the stage without changing the link', async () => {
    const calls: unknown[] = [];
    global.fetch = jest.fn(async (_url, init?: RequestInit) => {
      if (init?.method === 'POST') {
        calls.push(JSON.parse(String(init.body)));
        return jsonResponse({ queued: true }, 202);
      }
      return jsonResponse({
        ...unlinked,
        link: { personId: 38620, participantKey: 'borrower', stageTarget: calls.length ? undefined : 'Showing Homes' },
        activity: { status: 'no_activity', personStage: calls.length ? 'Showing Homes' : 'Lead' },
      });
    }) as typeof fetch;
    render(<IntelligencePanel referralId="ref-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sync buyer to Showing Homes' }));
    expect(await screen.findByText('Showing Homes')).toBeVisible();
    expect(calls).toEqual([{ expectedPersonId: 38620, expectedStage: 'Showing Homes' }]);
    expect(screen.queryByRole('button', { name: /Sync buyer/ })).toBeNull();
  });

  it.each([
    ['retry', /retry automatically/],
    ['shared', /Another buyer referral/],
  ] as const)('explains a %s stage update and keeps the stored stage visible', async (state, message) => {
    global.fetch = jest.fn(async () => jsonResponse({
      ...unlinked,
      link: { personId: 38620, participantKey: 'borrower', stageSync: { state } },
      activity: { status: 'no_activity', personStage: 'Under Contract', coverageDetail: null },
    })) as typeof fetch;
    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByText('Under Contract')).toBeVisible();
  });

  it('keeps the entered id when the save fails', async () => {
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') return jsonResponse({ officialScoring: false, access: 'allowed', saved: false, link: null, activity: { status: 'not_requested' } }, 400);
      return jsonResponse(unlinked);
    }) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    const input = await screen.findByLabelText('Follow Up Boss person id');
    fireEvent.change(input, { target: { value: '38620' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));

    expect(await screen.findByText("Couldn't save link.")).toBeInTheDocument();
    expect(screen.getByLabelText('Follow Up Boss person id')).toHaveValue('38620');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps the linked id when the activity read fails and retries the read only', async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const href = String(url);
      calls.push({ method, url: href, body: typeof init?.body === 'string' ? init.body : undefined });
      if (href.endsWith('/automations')) return jsonResponse({ personId: 38620, enrollments: [], choices: [] });
      if (method === 'PUT') {
        return jsonResponse({ officialScoring: false, access: 'allowed', saved: true, link: { personId: 38620, participantKey: 'borrower' }, activity: { status: 'not_requested' } });
      }
      if (calls.filter((call) => call.method === 'GET').length === 1) return jsonResponse(unlinked);
      return jsonResponse({
        officialScoring: false,
        access: 'allowed',
        link: { personId: 38620, participantKey: 'borrower' },
        activity: { status: 'unavailable' },
      });
    }) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    fireEvent.change(await screen.findByLabelText('Follow Up Boss person id'), { target: { value: '38620' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));

    expect(await screen.findByText('Linked to FUB contact 38620')).toBeInTheDocument();
    expect(screen.getByText("Activity couldn't load.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry activity' }));
    await waitFor(() => expect(calls.filter((call) => call.url.includes('retry=1'))).toHaveLength(1));
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
    expect(screen.getByText('Linked to FUB contact 38620')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText('Follow Up Boss person id')).toHaveValue('38620');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Follow Up Boss person id')).toBeNull();
    expect(await screen.findByText('No active automations for this contact.')).toBeVisible();
  });

  it('shows access denied without a link form', async () => {
    global.fetch = jest.fn(async () => jsonResponse({ officialScoring: false, access: 'denied', link: null, activity: { status: 'not_requested' } }, 403)) as typeof fetch;
    render(<IntelligencePanel referralId="ref-1" viewerRole="admin" />);
    expect(await screen.findByText("You don't have access to this activity.")).toBeInTheDocument();
    expect(screen.queryByText('FUB stage')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Follow Up Boss person id')).not.toBeInTheDocument();
    expect(screen.queryByText('This is not no activity.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Push to FUB' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open in FUB' })).toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['ready', 'unavailable', 'not_configured', 'not_found', 'no_activity'])('lets a manager open the saved customer once when activity is %s', async (status) => {
    global.fetch = jest.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith('/automations')) return jsonResponse({ code: 'fub_automations_restricted' }, 503);
      return jsonResponse({
        access: 'allowed',
        link: { personId: 38620, participantKey: 'borrower' },
        activity: { status, projectedClosings: [] },
      });
    });
    render(<IntelligencePanel referralId="ref-1" viewerRole="manager" />);
    const open = await screen.findByRole('link', { name: 'Open in FUB' });
    expect(open).toHaveAttribute('href', 'https://americanhomeagents3.followupboss.com/2/people/view/38620');
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    if (status !== 'not_configured') expect(await screen.findByText(/hasn’t enabled automation access/)).toBeVisible();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Push to FUB' })).toBeNull();
    expect(global.fetch).not.toHaveBeenCalledWith(expect.stringContaining('fub-send'), expect.anything());
  });

  it.each([-1, 0, 1.1, Number.MAX_SAFE_INTEGER + 1])('excludes an invalid FUB record link for person ID %s', async (personId) => {
    global.fetch = jest.fn(async () => jsonResponse({
      access: 'allowed', link: { personId, participantKey: 'borrower' }, activity: { status: 'not_configured' },
    }));
    render(<IntelligencePanel referralId="ref-1" viewerRole="manager" />);
    expect(await screen.findByText(/Linked to FUB contact/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Open in FUB' })).toBeNull();
  });

  it('keeps a saved link visible when Follow Up Boss is not configured', async () => {
    global.fetch = jest.fn(async () => jsonResponse({
      officialScoring: false,
      access: 'allowed',
      link: { personId: 38620, participantKey: 'borrower' },
      activity: { status: 'not_configured' },
    })) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('Linked to FUB contact 38620')).toBeInTheDocument();
    expect(screen.getByText("This customer is linked. The FUB activity connection is unavailable here.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry activity' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/referrals/ref-1/intelligence?retry=1', { cache: 'no-store' }));
    expect(screen.queryByText("This customer isn't linked.")).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Follow Up Boss person id')).not.toBeInTheDocument();
  });

  it('opens the same referral on the live site when preview activity is unavailable', async () => {
    const previous = process.env.NEXT_PUBLIC_VERCEL_ENV;
    process.env.NEXT_PUBLIC_VERCEL_ENV = 'preview';
    try {
      global.fetch = jest.fn(async () => jsonResponse({
        access: 'allowed', link: { personId: 38620, participantKey: 'borrower' }, activity: { status: 'not_configured' },
      })) as typeof fetch;
      render(<IntelligencePanel referralId="ref-1" />);
      expect(await screen.findByRole('link', { name: 'View activity on referrio.app' })).toHaveAttribute('href', 'https://referrio.app/referrals/ref-1');
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_VERCEL_ENV;
      else process.env.NEXT_PUBLIC_VERCEL_ENV = previous;
    }
  });

  it.each([['Nurture', 'Nurture'], [null, 'Unavailable']])('shows the contact stage with no communication history (%s)', async (personStage, expected) => {
    global.fetch = jest.fn(async () => jsonResponse({
      access: 'allowed', link: { personId: 100, participantKey: 'borrower' },
      activity: { status: 'no_activity', personStage, coverageDetail: null },
    })) as typeof fetch;
    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('FUB stage')).toBeVisible();
    expect(screen.getByText(expected!)).toBeVisible();
    expect(screen.getByText('No activity is stored for this contact.')).toBeVisible();
  });

  it('removes a link without creating another mapping', async () => {
    const bodies: unknown[] = [];
    global.fetch = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        bodies.push(JSON.parse(String(init.body)));
        return jsonResponse({ officialScoring: false, access: 'allowed', saved: true, link: null, activity: { status: 'not_requested' } });
      }
      return jsonResponse({
        officialScoring: false,
        access: 'allowed',
        link: { personId: 38620, participantKey: 'borrower' },
        activity: { status: 'no_activity' },
      });
    }) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('No activity is stored for this contact.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText("This customer isn't linked.")).toBeInTheDocument();
    expect(bodies).toEqual([{ participantKey: 'borrower', personId: null }]);
    expect(screen.queryByText('Linked to FUB contact 38620')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open in FUB' })).toBeNull();
  });

  it('keeps stored activity visible and puts an access failure in coverage details', async () => {
    global.fetch = jest.fn(async () => jsonResponse({
      officialScoring: false,
      access: 'allowed',
      link: { personId: 38620, participantKey: 'borrower' },
      activity: {
        status: 'ready',
        personStage: 'Actively shopping',
        incomplete: false,
        latest: { channel: 'text', direction: 'outbound', occurredAt: '2026-11-18T21:46:51.000Z', displayTime: '11/18/2026 2:46 PM' },
        followUp: { status: 'no_inbound', nextAction: 'No inbound call or text is stored.', detail: 'No inbound call or text is stored.' },
        fubAssignedUser: { id: 10, name: 'Andrew Landauer' },
        projectedClosings: [],
        referrioAgent: 'Weston Martin',
        agentsDiffer: true,
        freshnessNote: "Call coverage couldn't load.",
        coverageDetail: "Call coverage couldn't load. Stored activity is unchanged. This customer's API-visible text read is complete.",
      },
    })) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('Linked to FUB contact 38620')).toBeInTheDocument();
    expect(screen.getByText(/Text outbound, 11\/18\/2026 2:46 PM/)).toBeInTheDocument();
    expect(screen.getByText('Actively shopping')).toBeVisible();
    expect(screen.getByText(/Andrew Landauer \(10\)/)).toBeInTheDocument();
    expect(screen.getByText("Call coverage couldn't load.")).toBeInTheDocument();
    expect(screen.queryByText('Some stored activity may be missing.')).not.toBeInTheDocument();
    expect(screen.queryByText('Call collection is not finished. An API-visible collection is not every real-world call.')).not.toBeInTheDocument();
    expect(screen.getByText(/This customer's API-visible text read is complete/)).toBeInTheDocument();
    expect(screen.getByText('Coverage').closest('details')?.hasAttribute('open')).toBe(false);
  });

  it('shows an unfinished collection separately from an access failure', async () => {
    global.fetch = jest.fn(async () => jsonResponse({
      officialScoring: false,
      access: 'allowed',
      link: { personId: 38620, participantKey: 'borrower' },
      activity: {
        status: 'ready',
        incomplete: true,
        latest: { channel: 'text', direction: 'outbound', occurredAt: '2026-11-18T21:46:51.000Z', displayTime: '11/18/2026 2:46 PM' },
        followUp: { status: 'no_inbound', nextAction: 'No inbound call or text is stored.', detail: 'No inbound call or text is stored.' },
        fubAssignedUser: { id: 10, name: 'Andrew Landauer' },
        projectedClosings: [],
        referrioAgent: null,
        agentsDiffer: false,
        freshnessNote: 'Some stored activity may be missing.',
        coverageDetail: 'Call collection is not finished. An API-visible collection is not every real-world call.',
      },
    })) as typeof fetch;

    render(<IntelligencePanel referralId="ref-1" />);
    expect(await screen.findByText('Some stored activity may be missing.')).toBeInTheDocument();
    expect(screen.queryByText("Call coverage couldn't load.")).not.toBeInTheDocument();
    expect(screen.getByText(/Call collection is not finished/)).toBeInTheDocument();
  });
});
