import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { AhaAutoAssignSettings } from '@/components/forms/aha-auto-assign-settings';

const endpoint = '/api/admin/aha-auto-assign';
const originalFetch = global.fetch;
const off = { enabled: false, production: true, live: true };
const on = { ...off, enabled: true };

function response(data: unknown, status = 200) {
  return { ok: status === 200, status, json: async () => data };
}

function show(...replies: ReturnType<typeof response>[]) {
  global.fetch = jest.fn(async () => replies.shift()) as typeof fetch;
  render(
    <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
      <AhaAutoAssignSettings />
    </SWRConfig>,
  );
}

afterEach(() => {
  global.fetch = originalFetch;
});

it('saves both switch positions immediately and explains the scope', async () => {
  show(response(off), response(on), response(off));
  const toggle = await screen.findByRole('switch', { name: 'Auto-assign AHA email leads' });
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(toggle).toHaveAccessibleDescription(/Follow Up Boss.*until you turn it off.*AHA OOS/);
  fireEvent.click(toggle);
  expect(toggle).toBeDisabled();
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
  expect(global.fetch).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ enabled: true }),
  }));
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
  expect(global.fetch).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ enabled: false }),
  }));
});

it('rechecks the saved value after a failed change', async () => {
  show(response(on), response({}, 409), response(on));
  const toggle = await screen.findByRole('switch');
  fireEvent.click(toggle);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm the change');
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(global.fetch).toHaveBeenCalledTimes(3);
});

it('hides the setting for other admins', async () => {
  show(response({}, 403));
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  expect(screen.queryByText('Auto-assign AHA leads')).not.toBeInTheDocument();
  expect(screen.queryByRole('switch')).not.toBeInTheDocument();
});

it.each([
  { ...on, production: false, live: false, disabled: true },
  { ...off, live: false, disabled: true },
  { ...on, live: false, disabled: false },
])('makes preview read-only but allows production switch-off during an outage %j', async ({ disabled, ...data }) => {
  show(response(data));
  const toggle = await screen.findByRole('switch');
  expect(toggle).toHaveProperty('disabled', disabled);
});
