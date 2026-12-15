import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';

import { ProfileForm } from '@/components/forms/profile-form';
import { AgentAdminEditor } from '@/components/people/agent-admin-editor';
import { AgentRoutingBio } from '@/components/people/agent-routing-bio';
import { AgentRoutingProfile } from '@/components/people/agent-routing-profile';
import { routingFactKey } from '@/lib/routing-preview/types';

const endpoint = '/api/agents/agent-1/routing-profile';
const profile = { bio: 'Experienced with wells.', version: 2, facts: [] };
const note = { kind: 'strength', source: 'admin', side: 'both', detail: 'Some experience with wells' };
const deal = {
  kind: 'deal', source: 'screenshot', side: 'buy', city: 'Aurora', zip: '80013',
  date: '2026-02-23', price: 440000, loan: 'FHA',
} as const;
const originalFetch = global.fetch;
const request = jest.fn();
const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'admin' } } }) }));

beforeEach(() => {
  request.mockReset();
  mockRefresh.mockClear();
  global.fetch = request;
});
afterEach(() => {
  global.fetch = originalFetch;
});

function reply(body: unknown, status = 200) {
  request.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });
}

function showAdmin(defaultOpen = true, agentName = 'Avery Example') {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <AgentRoutingProfile agentId="agent-1" agentName={agentName} defaultOpen={defaultOpen} />
    </SWRConfig>,
  );
}

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

function expectRequest(index: number, url: string, method: string, body: unknown) {
  expect(request.mock.calls[index][0]).toBe(url);
  expect(request.mock.calls[index][1].method).toBe(method);
  expect(JSON.parse(request.mock.calls[index][1].body)).toEqual(body);
}

it('explains routing, actual coverage changes and external processing before analysis', async () => {
  reply(profile);
  showAdmin();
  const field = await screen.findByLabelText('Routing notes');
  expect(screen.getByText('Admin only')).toBeVisible();
  expect(screen.queryByText(/preview/i)).toBeNull();
  expect(screen.getByText(/used for routing new referrals/)).toHaveTextContent(
    /Existing assignments and KPIs stay unchanged.*updates the agent’s Areas covered/,
  );
  expect(field).toHaveAccessibleDescription(/text or screenshot to OpenAI.*Remove client names/);
  expect(screen.getByRole('button', { name: 'Analyze text' })).toHaveAccessibleDescription(/OpenAI/);
  fireEvent.change(field, { target: { value: 'Intro\nAvery\tBuyer' } });
  expect(field).toHaveAccessibleDescription(/reads spreadsheet rows directly/);
  expect(screen.queryByText(/OpenAI/)).toBeNull();
  click('Screenshot');
  expect(screen.getByRole('button', { name: 'Choose image' })).toHaveAccessibleDescription(/OpenAI.*discards the image/);
  click('Agent bio');
  expect(screen.getByRole('button', { name: 'Analyze bio' })).toHaveAccessibleDescription(/bio to OpenAI/);
  expect(request).toHaveBeenCalledTimes(1);
});

it('marks the local lab separately and keeps its approval notice scoped to sample data', async () => {
  reply(profile);
  reply({ facts: [note], warnings: [] });
  reply({ ...profile, facts: [note], version: 3 });
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <AgentRoutingProfile agentId="agent-1" agentName="Avery Example" localOnly defaultOpen />
    </SWRConfig>,
  );
  const field = await screen.findByLabelText('Routing notes');
  expect(screen.getByText('Local lab')).toBeVisible();
  expect(screen.getByText(/affect only sample data/)).toBeVisible();
  expect(field).toHaveAccessibleDescription(/Analysis runs locally/);
  expect(screen.queryByText(/OpenAI/)).toBeNull();
  fireEvent.change(field, { target: { value: note.detail } });
  click('Analyze text');
  fireEvent.click(await screen.findByRole('button', { name: 'Approve selected' }));
  expect(await screen.findByText('Sample routing profile updated.')).toBeVisible();
});

it('loads on demand, reviews and corrects selected suggestions before saving, then undoes the whole batch', async () => {
  const caution = { ...note, kind: 'caution', side: 'sell', detail: 'Check rural listings' };
  const travel = { ...note, kind: 'travel', detail: 'Ask about longer drives.' };
  const edited = { ...note, side: 'buy', detail: 'Some experience with wells and septic.' };
  reply(profile);
  reply({ facts: [note, caution, travel, note], warnings: ['Check the stated conditions.'] });
  reply({ ...profile, version: 3, facts: [edited, travel] });
  reply({ ...profile, version: 4 });
  showAdmin(false);
  expect(request).not.toHaveBeenCalled();
  click(/Routing profile/);
  const text = 'Some experience with wells. Check rural listings. Ask about longer drives.';
  fireEvent.change(await screen.findByLabelText('Routing notes'), { target: { value: text } });
  click('Analyze text');
  expect(await screen.findByText('Check the stated conditions.')).toBeInTheDocument();
  expect(screen.getByText('Skipped 1 duplicate entry.')).toBeInTheDocument();
  expectRequest(1, endpoint + '/analyze', 'POST', { source: 'admin', text });
  fireEvent.click(screen.getByLabelText('Include suggestion 2'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  fireEvent.change(screen.getByLabelText('Details'), { target: { value: edited.detail } });
  fireEvent.change(screen.getByLabelText('Side'), { target: { value: 'buy' } });
  expect(request).toHaveBeenCalledTimes(2);
  click('Approve selected');
  expect(await screen.findByText('Approved entries (2)')).toBeInTheDocument();
  expect(screen.getByText('Routing profile updated.')).toBeVisible();
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: [edited, travel] });
  click('Undo last change');
  expect(await screen.findByText('Last change undone.')).toBeInTheDocument();
  expectRequest(3, endpoint, 'PATCH', { version: 3, facts: [] });
});

it('sends only the current agent bio source and never approves cancelled drafts', async () => {
  reply(profile);
  reply({ facts: [{ ...note, source: 'bio' }], warnings: [] });
  showAdmin();
  fireEvent.click(await screen.findByRole('button', { name: 'Agent bio' }));
  expect(screen.getByText(profile.bio)).toBeInTheDocument();
  click('Analyze bio');
  await screen.findByText('Review suggestions');
  expectRequest(1, endpoint + '/analyze', 'POST', { source: 'bio' });
  click('Cancel');
  expect(screen.getByText('Approved entries (0)')).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(2);
});

it('links to the detected profile without moving or approving rows and clears the link when the input changes', async () => {
  reply(profile);
  reply({ facts: [], warnings: ['All 10 rows list Leah Wells as the buyer’s agent.'], suggestedProfile: { id: 'agent-2', name: 'Leah Wells' } });
  showAdmin();
  const input = await screen.findByLabelText('Routing notes');
  fireEvent.change(input, { target: { value: 'Pasted transaction rows' } });
  click('Analyze text');
  expect(await screen.findByRole('link', { name: 'Open Leah Wells’s routing profile' }))
    .toHaveAttribute('href', '/agents/agent-2?routing=1#routing-profile');
  expect(screen.queryByText('Approve selected')).toBeNull();
  fireEvent.change(input, { target: { value: 'New input' } });
  expect(screen.queryByRole('link')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it('accepts screenshot paste and upload, rejects oversized images and omits image bytes from approved entries', async () => {
  reply(profile);
  reply({ facts: [deal], warnings: [] });
  reply({ ...profile, facts: [deal] });
  showAdmin();
  const notes = await screen.findByLabelText('Routing notes');
  const screenshot = new File(['abc'], 'photo.png', { type: 'image/png' });
  fireEvent.paste(notes, { clipboardData: { files: [screenshot] } });
  await screen.findByAltText('Selected transaction screenshot');
  const oversized = new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Transaction screenshot'), { target: { files: [oversized] } });
  expect(screen.getByRole('alert')).toHaveTextContent('up to 3 MB');
  expect(screen.getByRole('button', { name: 'Analyze screenshot' })).toBeDisabled();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Transaction screenshot'), { target: { files: [screenshot] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Analyze screenshot' })).toBeEnabled());
  click('Analyze screenshot');
  expect(await screen.findByText(/Aurora 80013.*\$440,000.*FHA/)).toBeInTheDocument();
  expectRequest(1, endpoint + '/analyze', 'POST', { source: 'screenshot', image: 'data:image/png;base64,YWJj' });
  click('Approve selected');
  await screen.findByText('Approved entries (1)');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: [deal] });
  expect(screen.queryByAltText('Selected transaction screenshot')).toBeNull();
});

async function reviewScreenshot() {
  const file = new File(['abc'], 'table.png', { type: 'image/png' });
  fireEvent.paste(await screen.findByLabelText('Routing notes'), { clipboardData: { files: [file] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Analyze screenshot' })).toBeEnabled());
  click('Analyze screenshot');
  await screen.findByText('Review suggestions');
}

const mismatch = {
  facts: [deal],
  warnings: ['Check the highlighted deals. Approve only those that belong to Alexa Elliot.'],
  agentWarnings: { [routingFactKey(deal)]: 'Screenshot lists Alex Elliot as the buyer’s agent.' },
  suggestedProfile: { id: 'other', name: 'Alex Elliot' },
};

it('keeps mismatched deals on the selected profile through edits and saves only the approved data', async () => {
  const corrected = { ...deal, price: 445000 };
  reply(profile);
  reply({ ...mismatch, facts: [deal, { ...deal, price: 430000 }] });
  reply({ ...profile, facts: [corrected] });
  showAdmin(true, 'Alexa Elliot');
  await reviewScreenshot();
  expect(screen.getByText(/Screenshot lists Alex Elliot/)).toBeVisible();
  expect(screen.getByRole('link', { name: /Open Alex Elliot/ })).toBeVisible();
  fireEvent.click(screen.getByLabelText('Include suggestion 1'));
  expect(screen.getByRole('button', { name: 'Approve selected' })).toBeEnabled();
  fireEvent.click(screen.getByLabelText('Include suggestion 1'));
  fireEvent.click(screen.getByLabelText('Include suggestion 2'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  fireEvent.change(screen.getByLabelText('Sale price'), { target: { value: '$445k' } });
  expect(screen.getByText(/Screenshot lists Alex Elliot/)).toBeVisible();
  expect(request).toHaveBeenCalledTimes(2);
  click('Approve for Alexa Elliot');
  await screen.findByText('Approved entries (1)');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: [corrected] });
  expect(screen.queryByText(/Screenshot lists Alex Elliot/)).toBeNull();
});

it('lets the admin cancel a mismatched upload without saving or switching profiles', async () => {
  reply(profile);
  reply(mismatch);
  showAdmin(true, 'Alexa Elliot');
  await reviewScreenshot();
  expect(screen.getByRole('button', { name: 'Approve for Alexa Elliot' })).toBeEnabled();
  click('Cancel');
  expect(screen.getByText('Approved entries (0)')).toBeVisible();
  expect(screen.queryByText(/Alex Elliot/)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it('lets the admin supply a missing transaction side without inventing one', async () => {
  reply(profile);
  reply({ facts: [], pendingDeals: [{ ...deal, side: null }], warnings: ['Confirm the transaction side.'] });
  const corrected = { ...deal, side: 'sell' };
  reply({ ...profile, facts: [corrected] });
  showAdmin();
  await reviewScreenshot();
  expect(screen.getByLabelText('Side')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Approve for Avery Example' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Side'), { target: { value: 'sell' } });
  click('Approve for Avery Example');
  await screen.findByText('Approved entries (1)');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: [corrected] });
});

it('corrects existing deals, preserves the other entries and allows removal', async () => {
  const edited = { ...deal, side: 'sell', price: 455000 };
  reply({ ...profile, facts: [deal, note] });
  reply({ ...profile, version: 3, facts: [edited, note] });
  reply({ ...profile, version: 4, facts: [note] });
  showAdmin();
  await screen.findByText('Approved entries (2)');
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  fireEvent.change(screen.getByLabelText('Side'), { target: { value: 'sell' } });
  fireEvent.change(screen.getByLabelText('Sale price'), { target: { value: '$455k' } });
  expect(screen.getByLabelText('Sale price')).toHaveValue('$455,000');
  click('Save changes');
  await screen.findByText('Entry updated.');
  expectRequest(1, endpoint, 'PATCH', { version: 2, facts: [edited, note] });
  fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
  await screen.findByText('Entry removed.');
  expectRequest(2, endpoint, 'PATCH', { version: 3, facts: [note] });
});

const mcs = [
  { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Chris Lee' },
  { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'Nadia Kim' },
];
const enriched = {
  ...deal, address: '55 Example Dr Aurora, CO 80013', state: 'CO',
  loanOfficer: 'Christopher Lee', mcId: mcs[0].id, propertyType: 'Townhome',
};

it('shows transaction details, MC matches and only newly selected ZIPs in the coverage preview', async () => {
  const area = { label: 'Aurora', zipCodes: ['80012'] };
  const saved = { ...profile, mcs, coverage: [area] };
  const alreadyCovered = { ...deal, zip: '80012', date: '2026-02-01', price: 275000, loanOfficer: 'Unmatched Name' };
  reply(saved);
  reply({ facts: [enriched, alreadyCovered], warnings: [] });
  reply({ ...saved, facts: [enriched], version: 3, coverage: [{ ...area, zipCodes: ['80012', '80013'] }] });
  reply({ ...saved, version: 4 });
  showAdmin();
  fireEvent.change(await screen.findByLabelText('Routing notes'), { target: { value: 'Transactions' } });
  click('Analyze text');
  expect(await screen.findByText(/55 Example Dr Aurora, CO 80013.*Feb 23, 2026.*Townhome/)).toBeInTheDocument();
  expect(screen.getByText('Matched MC · Chris Lee')).toBeInTheDocument();
  expect(screen.getByText(/Loan officer reported as Unmatched Name/)).toBeInTheDocument();
  expect(screen.getByText('1 MC matched on 1 of 2 transactions')).toBeInTheDocument();
  const preview = screen.getByText(/1 new ZIP will be added/);
  expect(preview).toHaveTextContent('80013');
  expect(preview).not.toHaveTextContent('80012');
  fireEvent.click(screen.getByLabelText('Include suggestion 1'));
  expect(screen.getByText('All selected ZIPs are already covered.')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Include suggestion 1'));
  fireEvent.click(screen.getByLabelText('Include suggestion 2'));
  click('Approve selected');
  expect(await screen.findByText(/Areas covered · 2 ZIPs/)).toHaveTextContent('80012, 80013');
  expect(screen.getByText(/Added 1 ZIP to coverage/)).toHaveTextContent('80013');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: [enriched] });
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  click('Undo last change');
  expect(await screen.findByText(/Areas covered · 1 ZIP/)).not.toHaveTextContent('80013');
  expect(screen.getByText(/Removed 1 ZIP from coverage/)).toHaveTextContent('80013');
  expect(mockRefresh).toHaveBeenCalledTimes(2);
});

it('previews city coverage from approved positive text and excludes cautions and travel origins', async () => {
  const cityIndex = { Aurora: ['80013', '80014'], Greeley: ['80631', '80634'], Brush: ['80723'] };
  reply({ ...profile, mcs, coverage: [], cityIndex });
  reply({
    facts: [
      { ...note, detail: 'I serve buyers in Greeley' },
      { ...note, kind: 'caution', detail: 'Ask before trips to Brush' },
      { ...note, kind: 'travel', detail: 'Up to two hours from 80014' },
    ],
    warnings: [],
  });
  showAdmin();
  fireEvent.change(await screen.findByLabelText('Routing notes'), { target: { value: 'Service areas' } });
  click('Analyze text');
  const summary = await screen.findByText(/2 new ZIPs will be added/);
  expect(summary).toHaveTextContent('80631, 80634');
  expect(summary).not.toHaveTextContent(/80723|80014/);
  fireEvent.click(screen.getByLabelText('Include suggestion 1'));
  expect(screen.queryByText(/ZIPs will be added/)).toBeNull();
});

it('reviews a long city list as coverage, lets admins skip cities, and keeps all saved rows searchable', async () => {
  const cities = ['Greeley', 'Brush', ...Array.from({ length: 93 }, (_, i) => 'Example ' + (i + 1))];
  const cityIndex = Object.fromEntries(cities.map((city, i) => [city, [String(81000 + i)]]));
  const facts = cities.map(detail => ({ ...note, kind: 'coverage', detail }));
  const saved = facts.filter(fact => fact.detail !== 'Brush');
  const initial = { ...profile, cityIndex, coverage: [] };
  const coverage = saved.map(({ detail }) => ({ label: detail + ', CO', zipCodes: cityIndex[detail] }));
  reply(initial);
  reply({ facts, warnings: ['Unrecognized places need review.'] });
  reply({ ...initial, version: 3, facts: saved, coverage });
  reply({ ...initial, version: 4, facts: saved.slice(1), coverage: coverage.slice(1) });
  showAdmin();
  const text = '### My markets\n' + cities.map(city => '- ' + city).join('\n');
  fireEvent.change(await screen.findByLabelText('Routing notes'), { target: { value: text } });
  click('Analyze text');
  await screen.findByText('95 of 95 selected');
  expect(screen.getByText(/95 cities selected/)).toHaveTextContent('95 unique ZIPs');
  expect(screen.getByText('Unrecognized places need review.')).toBeInTheDocument();
  expect(screen.queryByText(/Experience ·/)).toBeNull();
  fireEvent.click(screen.getByLabelText('Select all'));
  expect(screen.getByText('0 of 95 selected')).toBeInTheDocument();
  expect(screen.getByText('Approve selected')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Select all'));
  const search = screen.getByLabelText('Find a city or ZIP in suggestions');
  fireEvent.change(search, { target: { value: '81001' } });
  expect(screen.getByText('Brush, CO')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Include Brush'));
  expect(screen.getByText('94 of 95 selected')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'greeley' } });
  expect(screen.getByText('Greeley, CO')).toBeInTheDocument();
  click('Approve selected');
  await screen.findByText('Approved entries (94)');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: saved });
  expect(screen.queryByLabelText('Edit Greeley')).toBeNull();
  click(/Coverage.*94 areas/);
  fireEvent.change(screen.getByLabelText('Search coverage entries by city or ZIP'), { target: { value: '81000' } });
  expect(screen.getByText('1 of 94 shown')).toBeInTheDocument();
  click('Remove Greeley');
  await screen.findByText('Approved entries (93)');
  expectRequest(3, endpoint, 'PATCH', { version: 3, facts: saved.slice(1) });
});

it('counts distinct cities sharing an existing ZIP and preserves coverage when correcting a draft', async () => {
  const cityIndex = { Denver: ['80214'], Lakewood: ['80214'], Edgewater: ['80214'] };
  const coverage = [{ label: 'Denver, CO', zipCodes: ['80214'] }];
  const areas = ['Lakewood', 'Edgewater'].map(detail => ({ ...note, kind: 'coverage', detail }));
  const corrected = [{ ...areas[0], detail: '80214', side: 'buy' }, areas[1]];
  reply({ ...profile, coverage, cityIndex });
  reply({ facts: areas, warnings: [] });
  reply({ ...profile, coverage, cityIndex, facts: corrected, version: 3 });
  showAdmin();
  fireEvent.change(await screen.findByLabelText('Routing notes'), { target: { value: '- Lakewood\n- Edgewater' } });
  click('Analyze text');
  expect(await screen.findByText(/2 cities selected/)).toHaveTextContent('1 unique ZIP');
  expect(screen.getByText(/0 new ZIPs/)).toBeInTheDocument();
  click('Edit Lakewood');
  expect(screen.getByLabelText('Type')).toHaveValue('coverage');
  fireEvent.change(screen.getByLabelText('Side'), { target: { value: 'buy' } });
  fireEvent.change(screen.getByLabelText('Colorado city or ZIP'), { target: { value: 'Not an area' } });
  expect(screen.getByText('Approve selected')).toBeDisabled();
  expect(screen.getByText(/No matching ZIPs/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Colorado city or ZIP'), { target: { value: '80214' } });
  click('Approve selected');
  await screen.findByText('Approved entries (2)');
  expectRequest(2, endpoint, 'PATCH', { version: 2, facts: corrected });
  click(/Coverage.*2 areas/);
  click('Edit Edgewater');
  expect(screen.getByLabelText('Type')).toHaveValue('coverage');
  expect(screen.getByLabelText('Colorado city or ZIP')).toHaveValue('Edgewater');
});

it('updates the matched MC when the officer changes, supports manual selection and saves explicit unlinking', async () => {
  reply({ ...profile, facts: [enriched], mcs });
  const corrected = {
    ...enriched, address: '22 Example Rd Aurora, CO 80019', zip: '80019', loanOfficer: 'Nadia Kim',
    propertyType: 'Condo', mcId: null,
  };
  reply({ ...profile, version: 3, facts: [corrected], mcs });
  showAdmin();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  const name = screen.getByLabelText('Loan officer (optional)');
  const selected = screen.getByLabelText('Referrio MC (optional)');
  expect(selected).toHaveValue(mcs[0].id);
  fireEvent.change(name, { target: { value: 'Nadia K.' } });
  expect(selected).toHaveValue('');
  fireEvent.change(selected, { target: { value: mcs[1].id } });
  expect(selected).toHaveValue(mcs[1].id);
  expect(name).toHaveValue('Nadia K.');
  fireEvent.change(name, { target: { value: 'Christopher Lee' } });
  expect(selected).toHaveValue(mcs[0].id);
  fireEvent.change(name, { target: { value: 'Nadia Kim' } });
  expect(selected).toHaveValue(mcs[1].id);
  fireEvent.change(selected, { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Full property address (optional)'), { target: { value: '22 Example Rd Aurora, CO 80014' } });
  expect(screen.getByLabelText('ZIP (optional)')).toHaveValue('80014');
  fireEvent.change(screen.getByLabelText('ZIP (optional)'), { target: { value: '80019' } });
  fireEvent.change(screen.getByLabelText('Property type (optional)'), { target: { value: 'Condo' } });
  click('Save changes');
  await screen.findByText('Entry updated.');
  expectRequest(1, endpoint, 'PATCH', { version: 2, facts: [corrected] });
  expect(screen.queryByText(/Matched MC · Nadia Kim/)).toBeNull();
});

it('refreshes coverage in an open agent editor without dropping unrelated changes', async () => {
  reply({ agentSources: [] });
  const agent = { _id: 'agent-1', name: 'Avery Example', email: 'agent@example.org' };
  const covered = { ...agent, coverageLocations: [{ label: 'Aurora', zipCodes: ['80013'] }] };
  const { rerender } = render(<AgentAdminEditor agent={agent} />);
  await act(async () => {});
  const name = screen.getByDisplayValue(agent.name);
  fireEvent.change(name, { target: { value: 'Avery Changed' } });
  rerender(<AgentAdminEditor agent={covered} />);
  expect(screen.getByText('Aurora')).toBeInTheDocument();
  expect(name).toHaveValue('Avery Changed');
  rerender(<AgentAdminEditor agent={agent} />);
  expect(screen.queryByText('Aurora')).toBeNull();
  expect(name).toHaveValue('Avery Changed');
});

const mixedCoverage = {
  _id: 'agent-1', name: 'Avery Example', email: 'agent@example.org', phone: '720-555-0123',
  role: 'agent', active: true, statesLicensed: ['CO'], coverageAreas: ['80013', '80014', '80014'],
  coverageLocations: [{ label: 'Aurora', zipCodes: ['80013'] }], specialties: [], languages: [],
};

it('retains legacy ZIP-only coverage alongside named locations when admins edit the agent', async () => {
  reply({ agentSources: [] });
  reply(mixedCoverage);
  render(<AgentAdminEditor agent={mixedCoverage} />);
  expect(screen.getByRole('button', { name: 'Remove 80014' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove 80013' })).toBeNull();
  click('Save changes');
  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  expect(JSON.parse(request.mock.calls[1][1].body).coverageAreas).toEqual(['80013', '80014']);
});

it('retains legacy ZIP-only coverage alongside named locations when agents save My profile', async () => {
  reply(mixedCoverage);
  reply({ bio: '' });
  reply(mixedCoverage);
  reply(mixedCoverage);
  render(<SWRConfig value={{ provider: () => new Map() }}><ProfileForm /></SWRConfig>);
  await screen.findByRole('button', { name: 'Save bio' });
  click('Edit profile');
  expect(screen.getByRole('button', { name: 'Remove 80014' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove 80013' })).toBeNull();
  click('Save profile');
  await screen.findByRole('button', { name: 'Edit profile' });
  expect(request.mock.calls[2][0]).toBe('/api/me/profile');
  expect(JSON.parse(request.mock.calls[2][1].body).coverageAreas).toEqual(['80013', '80014']);
});

it('keeps long notes intact for correction and blocks analysis until they fit', async () => {
  reply(profile);
  showAdmin();
  const text = 'a'.repeat(10001);
  const field = await screen.findByLabelText('Routing notes');
  fireEvent.change(field, { target: { value: text } });
  expect(field).toHaveValue(text);
  expect(screen.getByRole('alert')).toHaveTextContent('10,000');
  expect(screen.getByRole('button', { name: 'Analyze text' })).toBeDisabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it('prevents accidental overwrite of a newer profile after a manual entry conflicts', async () => {
  reply(profile);
  reply({ error: 'Profile changed.' }, 409);
  reply({ ...profile, version: 3, facts: [deal] });
  showAdmin();
  fireEvent.click(await screen.findByRole('button', { name: 'Add manually' }));
  expect(screen.getByRole('button', { name: 'Approve entry' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Details'), { target: { value: note.detail } });
  click('Approve entry');
  expect(await screen.findByRole('alert')).toHaveTextContent('Profile changed.');
  expectRequest(1, endpoint, 'PATCH', { version: 2, facts: [note] });
  expect(screen.getByRole('button', { name: 'Approve entry' })).toBeDisabled();
  click('Reload profile');
  await screen.findByText('Approved entries (1)');
  expect(request).toHaveBeenCalledTimes(3);
});

it('keeps the agent editor limited to the signed-in agent’s bio', async () => {
  reply({ bio: '' });
  reply({ bio: profile.bio });
  reply({ bio: '' });
  render(<SWRConfig value={{ provider: () => new Map() }}><AgentRoutingBio agentId="abc" /></SWRConfig>);
  const field = await screen.findByRole('textbox', { name: /About your work/ });
  expect(screen.queryByRole('button', { name: /Analyze|Approve|Screenshot/ })).toBeNull();
  expect(screen.getByText(/only you and admins can read your bio/i)).toHaveTextContent(/OpenAI.*KPIs/);
  expect(field).toHaveAttribute('maxlength', '4000');
  fireEvent.change(field, { target: { value: ' ' + profile.bio } });
  click('Save bio');
  await screen.findByText('Bio saved.');
  expectRequest(1, '/api/me/routing-bio', 'PUT', { bio: profile.bio });
  fireEvent.change(field, { target: { value: '' } });
  expect(screen.getByText(/coverage based only on your previous bio/)).toBeVisible();
  click('Clear bio');
  await screen.findByText('Bio cleared.');
  expectRequest(2, '/api/me/routing-bio', 'PUT', { bio: '' });
  expect(request).toHaveBeenCalledTimes(3);
});
