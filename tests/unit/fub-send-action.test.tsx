import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  const { read, send, link } = setup();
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
  read.mockReturnValueOnce(json({ ...preview, attemptStatus: 'partial_failure' }));
  finish(json({ status: 'partial_failure', steps: [{ status: 'failed', errorMessage: 'Couldn’t save the note.' }] }));
  expect(await screen.findByRole('link', { name: 'Open in FUB' })).toHaveAttribute('href', expect.stringMatching(/view\/123$/));
  expect(await screen.findByText('Couldn’t save the note.')).toBeVisible();
  send.mockResolvedValueOnce(json({ status: 'success' }));
  read.mockReturnValueOnce(json({ ...preview, attemptStatus: 'success' }));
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
  read.mockReturnValueOnce(json({ ...preview, attemptStatus: 'success', waitingFor: ['mortgage consultant'] }));
  fireEvent.click(push());
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(screen.getByText('Waiting for mortgage consultant details.')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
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

it('asks for an explicit agent type on an early push and sends nothing on cancel', async () => {
  const { read, send } = setup();
  read.mockReturnValue(json({ ...preview, needsDesignation: true, mappingState: 'missing' }));
  render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(push());
  const dialog = within(screen.getByRole('dialog', { name: 'Which type of agent will handle this referral?' }));
  const choices = dialog.getAllByRole('radio');
  expect(choices).toHaveLength(3);
  expect(choices[0]).toHaveAccessibleName('AHA OOS Kristen Truong');
  expect(choices[1]).toHaveAccessibleName('AGIT Kristen Truong');
  expect(choices[2]).toHaveAccessibleName('AHA Logan Graham, broker');
  for (const choice of choices) expect(choice).not.toBeChecked();
  const confirm = dialog.getByRole('button', { name: 'Push to FUB' });
  expect(confirm).toBeDisabled();
  fireEvent.click(choices[0]);
  expect(confirm).toBeEnabled();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(push());
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Push to FUB' })).toBeDisabled();
  fireEvent(screen.getByRole('dialog'), new Event('cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ['AHA_OOS', 'AHA OOS', 'OOS agent'],
  ['AGIT', 'AGIT', 'AGIT agent'],
  ['AHA', 'AHA', 'AHA agent'],
])('saves the %s choice on first push and reuses it on a retry without asking again', async (designation, label, agent) => {
  const { read, send, link } = setup();
  read.mockReturnValueOnce(json({ ...preview, needsDesignation: true }));
  render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(push());
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByText(label));
  read.mockReturnValueOnce(json({ ...preview, approvalKey: 'saved-key', designation, attemptStatus: 'partial_failure' }));
  send.mockResolvedValueOnce(json({ status: 'partial_failure' }));
  link(456);
  fireEvent.click(dialog.getByRole('button', { name: 'Push to FUB' }));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(screen.getByRole('link', { name: 'Open in FUB' })).toHaveAttribute('href', expect.stringMatching(/view\/456$/));
  read.mockReturnValueOnce(json({ ...preview, designation, attemptStatus: 'success', waitingFor: [agent, 'mortgage consultant'] }));
  send.mockResolvedValueOnce(json({ status: 'success' }));
  fireEvent.click(retry);
  expect(await screen.findByText(`Waiting for ${agent} and mortgage consultant details.`)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(send.mock.calls).toEqual([
    ['/api/referrals/ref-1/fub-send', { approvalKey: 'reviewed', designation }],
    ['/api/referrals/ref-1/fub-send', { approvalKey: 'saved-key' }],
  ]);
});

it('offers only the new details, refreshes the same customer and recognizes an update after losing its response', async () => {
  const { read, send } = setup(123);
  const sent = { ...preview, attemptStatus: 'success', designation: 'AGIT' };
  read.mockReturnValueOnce(json({ ...sent, waitingFor: ['AGIT agent', 'mortgage consultant'] }));
  const view = render(admin());
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  read.mockReturnValueOnce(json({ ...sent, updates: ['mortgage consultant'], waitingFor: ['AGIT agent'], approvalKey: 'mc-details' }));
  view.rerender(admin('added-mc'));
  const update = await screen.findByRole('button', { name: 'Update FUB' });
  expect(screen.getByText('Ready to add mortgage consultant details. Waiting for AGIT agent details.')).toBeVisible();
  send.mockResolvedValueOnce(json({ status: 'success' }));
  read.mockReturnValueOnce(json({ ...sent, waitingFor: ['AGIT agent'] }));
  fireEvent.click(update);
  expect(await screen.findByText('Waiting for AGIT agent details.')).toBeVisible();
  read.mockReturnValueOnce(json({ ...sent, updates: ['AGIT agent'], approvalKey: 'agent-details' }));
  view.rerender(admin('added-agent'));
  expect(await screen.findByText('Ready to add AGIT agent details.')).toBeVisible();
  send.mockRejectedValueOnce(new Error('Response lost'));
  read.mockReturnValueOnce(json(sent));
  fireEvent.click(screen.getByRole('button', { name: 'Update FUB' }));
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(screen.getByText('AGIT referral.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open in FUB' })).toHaveAttribute('href', expect.stringMatching(/view\/123$/));
  expect(send.mock.calls).toEqual([
    ['/api/referrals/ref-1/fub-send', { approvalKey: 'mc-details' }],
    ['/api/referrals/ref-1/fub-send', { approvalKey: 'agent-details' }],
  ]);
});

it('shows both contact types and blocks the update when the preview reports a conflict', async () => {
  const { read, send } = setup(123);
  const pending = { ...preview, attemptStatus: 'success', updates: ['mortgage consultant', 'OOS agent'] };
  read.mockReturnValueOnce(json(pending));
  const view = render(admin());
  expect(await screen.findByText('Ready to add mortgage consultant and OOS agent details.')).toBeVisible();
  read.mockReturnValueOnce(json({ ...pending, review: 'The FUB owner changed. Review the customer.' }));
  view.rerender(admin('owner-change'));
  expect(await screen.findByText('The FUB owner changed. Review the customer.')).toBeVisible();
  const update = screen.getByRole('button', { name: 'Update FUB' });
  expect(update).toBeDisabled();
  fireEvent.click(update);
  expect(send).not.toHaveBeenCalled();
});

it('clears an unconfirmed early choice if a Referrio agent is assigned while the dialog is open', async () => {
  const { read, send } = setup();
  read.mockReturnValueOnce(json({ ...preview, needsDesignation: true }));
  const view = render(admin());
  await waitFor(() => expect(push()).toBeEnabled());
  fireEvent.click(push());
  fireEvent.click(screen.getByRole('radio', { name: /AGIT/ }));
  read.mockReturnValueOnce(json({ ...preview, approvalKey: 'assigned', designation: 'AHA' }));
  view.rerender(admin('assigned'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(push()).toBeEnabled());
  expect(push()).not.toHaveAttribute('aria-haspopup');
  expect(send).not.toHaveBeenCalled();
});

it('checks an uncertain contact update without another write, then retries only the confirmed incomplete update', async () => {
  const { read, send } = setup(123);
  const details = { ...preview, updates: ['AGIT agent'], designation: 'AGIT' };
  read.mockReturnValueOnce(json({ ...details, attemptStatus: 'success' }));
  const view = render(admin());
  const update = await screen.findByRole('button', { name: 'Update FUB' });
  read.mockReturnValueOnce(json({ ...details, attemptStatus: 'ambiguous' }));
  send.mockResolvedValueOnce(json({ status: 'ambiguous' }));
  fireEvent.click(update);
  const check = await screen.findByRole('button', { name: 'Check status' });
  read.mockReturnValueOnce(json({ ...details, attemptStatus: 'partial_failure', approvalKey: 'retry-update' }));
  fireEvent.click(check);
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(send).toHaveBeenCalledTimes(1);
  read.mockReturnValueOnce(json({ ...preview, attemptStatus: 'success' }));
  send.mockResolvedValueOnce(json({ status: 'success' }));
  fireEvent.click(retry);
  expect(await screen.findByRole('button', { name: 'Sent to FUB' })).toBeDisabled();
  expect(send.mock.calls[1]).toEqual(['/api/referrals/ref-1/fub-send', { approvalKey: 'retry-update' }]);
  expect(view.queryByRole('dialog')).toBeNull();
});
