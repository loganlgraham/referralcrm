import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IntelligencePanel } from '@/components/referrals/intelligence-panel';

const original = global.fetch;
afterEach(() => { global.fetch = original; });
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body } as Response);
const preview = { approvalKey: 'reviewed', mappingState: 'ready', selectedAgentName: 'Test Agent', attemptStatus: null };
const admin = (refreshKey = '') => <IntelligencePanel referralId="ref-1" viewerRole="admin" refreshKey={refreshKey} />;
const push = () => screen.getByRole('button', { name: 'Push to FUB' });

function setup(initialPerson: number | null = null) {
  let personId = initialPerson;
  const read = jest.fn(() => json(preview));
  const send = jest.fn<Promise<Response>, [string, unknown]>();
  global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    if (init?.method === 'POST') return send(path, JSON.parse(String(init.body)));
    if (path.endsWith('/fub-send')) return read();
    if (path.endsWith('/automations')) return json({ personId, enrollments: [], choices: [] });
    if (init?.method === 'PUT') personId = Number(JSON.parse(String(init.body)).personId) || null;
    return json({
      access: 'allowed',
      saved: init?.method === 'PUT',
      link: personId ? { personId, participantKey: 'borrower' } : null,
      activity: { status: 'no_activity' },
    });
  });
  return { read, send, link: (id: number) => { personId = id; } };
}

it('pushes once without changing stage and refreshes the saved customer even on a partial failure', async () => {
  const { send, link } = setup();
  let finish!: (response: Response) => void;
  send.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(push());
  const sending = screen.getByRole('button', { name: 'Sending…' });
  expect(sending).toBeDisabled();
  fireEvent.click(sending);
  expect(send.mock.calls).toEqual([['/api/referrals/ref-1/fub-send', { approvalKey: 'reviewed' }]]);
  link(123);
  finish(json({ status: 'partial_failure', steps: [{ status: 'failed', errorMessage: 'Couldn’t save the note.' }] }));
  expect(await screen.findByRole('link', { name: 'Open in FUB' })).toHaveAttribute('href', expect.stringMatching(/view\/123$/));
  expect(await screen.findByText('Couldn’t save the note.')).toBeVisible();
  send.mockResolvedValueOnce(json({ status: 'success' }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  const sent = await screen.findByRole('button', { name: 'Sent to FUB' });
  expect(sent).toBeDisabled();
  fireEvent.click(sent);
  expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Paired/)).toBeNull();
});

it('lets a linked customer receive a first push and reloads approval after link edits', async () => {
  const { read, send } = setup(123);
  render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  expect(push()).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Follow Up Boss person id'), { target: { value: '321' } });
  read.mockReturnValue(json({ ...preview, approvalKey: 'corrected' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Open in FUB' })).toHaveAttribute('href', expect.stringMatching(/view\/321$/)));
  await waitFor(() => expect(push()).toBeEnabled());
  send.mockResolvedValueOnce(json({ status: 'success' }));
  fireEvent.click(push());
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(send).toHaveBeenCalledWith('/api/referrals/ref-1/fub-send', { approvalKey: 'corrected' });
});

it('reloads readiness after assignment, mapping and automatic sends, without repeating a completed send', async () => {
  const { read, send, link } = setup();
  read.mockReturnValueOnce(json({ code: 'agent_missing', error: 'Assign an agent before sending.' }, 409));
  const view = render(admin());
  expect(await screen.findByText('Assign an agent before sending.')).toBeVisible();
  expect(push()).toBeDisabled();
  read.mockReturnValueOnce(json({ ...preview, mappingState: 'missing' }));
  view.rerender(admin('assigned'));
  expect(await screen.findByText(/Verify the Follow Up Boss account for Test Agent/)).toBeVisible();
  expect(push()).toBeDisabled();
  view.rerender(admin('mapped'));
  await waitFor(() => expect(push()).toBeEnabled());
  read.mockReturnValue(json({ ...preview, attemptStatus: 'success' }));
  link(123);
  view.rerender(admin('Paired'));
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  expect(await screen.findByText(/restore the link/)).toBeVisible();
  expect(screen.queryByRole('link')).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it.each(['pending', 'running', 'ambiguous'])('checks a %s handoff without repeating any writes', async (attemptStatus) => {
  const { read, send, link } = setup();
  read.mockReturnValueOnce(json({ ...preview, attemptStatus }));
  render(admin());
  const check = await screen.findByRole('button', { name: 'Check status' });
  read.mockReturnValue(json({ ...preview, attemptStatus: 'success' }));
  link(123);
  fireEvent.click(check);
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(await screen.findByRole('link', { name: 'Open in FUB' })).toBeVisible();
  expect(send).not.toHaveBeenCalled();
});

it('requires a status check after losing a response and blocks sending after a conflict', async () => {
  const { read, send } = setup();
  send.mockRejectedValueOnce(new Error('Timed out'));
  render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(push());
  const check = await screen.findByRole('button', { name: 'Check status' });
  read.mockReturnValue(json({ code: 'approval_changed', error: 'Review the previous send.' }, 409));
  fireEvent.click(check);
  expect(await screen.findByText('Review the previous send.')).toBeVisible();
  expect(push()).toBeDisabled();
  expect(send).toHaveBeenCalledTimes(1);
});
