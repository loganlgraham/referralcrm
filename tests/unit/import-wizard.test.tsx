import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import JSZip from 'jszip';
import { toast } from 'sonner';
import { ImportWizard } from '@/components/imports/import-wizard';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() } }));

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

it.each(['csv', 'zip'])('previews a %s, applies only approved matches and reports partial results', async ext => {
  const csv = 'Agent Name,Work Email,Mobile\nCasey Sample,casey@example.com,3035550148\nTaylor Example,invalid,123\n';
  const archive = new JSZip().file('contacts.csv', csv);
  const file = ext === 'zip'
    ? new File([await archive.generateAsync({ type: 'blob' })], 'contacts.zip')
    : new File([csv], 'contacts.csv');
  const mapping = { 'Agent Name': 'name', 'Work Email': 'email', Mobile: 'phone' };
  const network = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({
    mappingSuggestions: mapping,
    rowIssues: [{ rowIndex: 1, message: 'Check the email and phone.' }],
    standardizedRows: [{ 'Agent Name': 'Casey Sample', 'Work Email': 'casey@example.com', Mobile: '303-555-0148' },
      { 'Agent Name': 'Taylor Example', 'Work Email': 'invalid', Mobile: '123' }],
  }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ imported: 1, skipped: 1 }) });
  global.fetch = network;
  const { container } = render(<ImportWizard />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Agent' } });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await screen.findByText('Suggested matches');
  expect(network.mock.calls[0][0]).toBe('/api/imports/assist');
  const input = JSON.parse(network.mock.calls[0][1].body);
  expect(input.entity).toBe('Agent');
  expect(input.rows).toHaveLength(2);
  expect(input.rows[0].Mobile).toBe('3035550148');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Apply suggestions');
  click('Continue');
  expect(screen.getByText('303-555-0148')).toBeVisible();
  expect(screen.getByText(/Check the email/)).toHaveTextContent('Row 2');
  click('Continue');
  expect(network).toHaveBeenCalledTimes(1);
  click('Start import');
  expect(screen.getByRole('button', { name: 'Importing…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  click('Importing…');
  expect(network).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('1 skipped')));
  const [endpoint, { body }] = network.mock.calls[1];
  expect(endpoint).toBe('/api/imports');
  expect(JSON.parse(body.get('mapping'))).toEqual(mapping);
  expect(body.get('file').name).toMatch(/\.csv$/);
  expect(body.has('assistantInsights')).toBe(false);
});
