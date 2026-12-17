/** @jest-environment node */
import type { McReportEmailInput, McReportReferral } from '@/lib/mc-referral-report';
import { buildMcReferralReportEmail } from '@/lib/server/mc-referral-report-email';

const originalFetch = global.fetch;
const originalKey = process.env.OPENAI_API_KEY;
const now = new Date('2026-12-14T14:00:00Z');
const since = new Date('2026-12-07T14:00:00Z');
const recent = new Date('2026-12-14T01:00:00Z');
const hidden = { content: 'Private note body', createdAt: recent, hiddenFromMc: true };
const evidence = 'David asked for payment estimates at $425,000 and $445,000.';
const request = 'David asked you to compare monthly payments at $425,000 and $445,000.';
const summary = 'David narrowed his search to two homes in Parker.';
const buyer: McReportReferral = {
  id: '1',
  borrower: 'David Martinez',
  borrowerPhone: '+1 (303) 555-0141',
  borrowerEmail: ' david@example.com ',
  agent: { name: 'Amanda Wilson', email: 'amanda@example.com', phone: '+1 (720) 555-0138' },
  stage: 'Active Lead',
  closingDate: null,
  updatedAt: recent,
  changed: true,
  notes: [
    hidden,
    { createdAt: recent, content: [
      'David toured four homes in Parker and chose two. https://private.example.com',
      evidence,
      'CobwrFirst: Taylor', 'CobwrLast: Client', 'CobwrPhone: 720-555-0140',
      'CobwrEmail: secret@example.com', 'Loan number: 01234567890',
      'SSN 123-45-6789', 'Contact 1234 Main St', 'https://private.example.com',
    ].join('\n') },
  ],
};
const other: McReportReferral = {
  ...buyer,
  id: '2',
  borrower: 'Nina & Chris',
  borrowerPhone: '9705550152',
  borrowerEmail: 'nina@example.com',
  changed: false,
  updatedAt: new Date('2026-12-04T12:00:00Z'),
  closingDate: new Date('2026-12-28T00:00:00Z'),
  stage: 'Under Contract',
  agent: { name: 'Laura Chen', email: 'laura@example.com', phone: '3035550123' },
  notes: [{ content: 'Unchanged note', createdAt: recent }],
};
const input: McReportEmailInput = {
  now, since, cadence: 'weekly', mcName: 'Chris Jones',
  referrals: [buyer, other], metrics: { newReferrals: 5, newContracts: 3, closings: 2 },
};
const completion = (result: unknown, finish = 'stop') => Response.json({
  choices: [{ finish_reason: finish, message: { content: JSON.stringify(result) } }],
});

beforeEach(() => {
  process.env.OPENAI_API_KEY = 'test-key';
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
});

function updateFor(notes: McReportReferral['notes']) {
  return buildMcReferralReportEmail({ ...input, referrals: [{ ...buyer, notes }] });
}

it.each([
  ['Kristen Truong', 'admin', 'CTE - no answer', 'Kristen Truong called, texted, and emailed the buyer.'],
  ['Kristen Truong', 'admin', "CTE'd David again, no reply", 'Kristen Truong called, texted, and emailed the buyer.'],
  ['Logan Graham', 'admin', 'Reached out to David Martinez yesterday.', 'Logan Graham reached out to the buyer.'],
  ['Logan Graham', 'admin', 'I CTE’d the buyer.', 'Logan Graham called, texted, and emailed the buyer.'],
  ['Amanda Wilson', 'agent', "cte'd client", 'Agent Amanda Wilson called, texted, and emailed the buyer.'],
  ['Chris Jones', 'mc', 'I reached out to the buyer.', 'MC Chris Jones reached out to the buyer.'],
  ['Kristen Truong', 'admin', 'I emailed the agent.', 'Kristen Truong emailed the agent.'],
  ['Kristen Truong', 'admin', "The agent CTE'd the borrower.", 'The agent called, texted, and emailed the buyer.'],
  ['admin@example.com', 'admin', 'CTEd', 'An admin called, texted, and emailed the buyer.'],
])('names the actor in both formats for a %s (%s) note saying %s', async (authorName, authorRole, content, expected) => {
  delete process.env.OPENAI_API_KEY;
  const { text, html } = await updateFor([{ authorName, authorRole, content, createdAt: recent }]);
  for (const body of [text, html]) {
    expect(body).toContain(expected);
    expect(body).not.toMatch(/\bcte(?:['’]?d)?\b|admin@example.com/i);
  }
});

it('keeps actions separate from their outcomes and ignores old, hidden and imported authors', async () => {
  (global.fetch as jest.Mock).mockResolvedValue(completion({ summary: 'David has not replied yet.' }));
  const { html, text } = await updateFor([
    { createdAt: recent, authorName: 'Kristen Truong', authorRole: 'admin', content: 'CTE.' },
    { createdAt: now, authorName: 'Amanda Wilson', authorRole: 'agent', content: 'I texted the buyer. No reply yet.' },
    { ...hidden, authorName: 'Private Name', authorRole: 'admin', content: 'CTE' },
    { createdAt: now, authorRole: 'system', authorName: 'Inbound Email Import', content: 'CTE' },
    { createdAt: since, authorName: 'Logan Graham', authorRole: 'admin', content: 'CTE' },
  ]);
  for (const body of [text, html]) {
    expect(body).toContain('Agent Amanda Wilson texted the buyer. Kristen Truong called, texted, and emailed the buyer. David has not replied yet.');
    expect(body).not.toMatch(/Private Name|Inbound Email Import|Logan Graham/);
  }
  const payload = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  const source = JSON.parse(payload.messages[1].content);
  expect(source.firstName).toBe('David');
  expect(source.notes).toMatchObject([
    { authorName: 'Amanda Wilson', authorRole: 'agent', recent: true },
    { authorName: 'Kristen Truong', authorRole: 'admin', recent: true },
    { authorName: 'Logan Graham', authorRole: 'admin', recent: false },
  ]);
  expect(JSON.stringify(source)).not.toMatch(/Private Name|Inbound Email Import|amanda@example.com|720-555/);
});

it('distinguishes a reported actor from the author and expands shorthand left in the generated summary', async () => {
  (global.fetch as jest.Mock).mockResolvedValue(completion({ summary: 'Kristen CTE’d the buyer.' }));
  const { text } = await updateFor([{
    createdAt: recent, authorName: 'Logan Graham', authorRole: 'admin', content: "I confirmed Kristen CTE'd the buyer."
  }]);
  expect(text).toContain('Kristen called, texted, and emailed the buyer.');
  expect(text).not.toContain('Logan Graham called');
});

it('does not guess at missing attribution or turn planned outreach into completed contact', async () => {
  delete process.env.OPENAI_API_KEY;
  const { text } = await updateFor([
    { createdAt: now, content: 'CTE' },
    { createdAt: recent, authorName: 'Kristen Truong', authorRole: 'admin', content: "I didn't CTE the buyer." },
    { createdAt: recent, authorName: 'Logan Graham', authorRole: 'admin', content: 'Will CTE tomorrow.' },
  ]);
  expect(text).toContain('The note does not identify who called, texted, and emailed the buyer.');
  expect(text).not.toMatch(/Kristen Truong|Logan Graham|Amanda Wilson called/);
});

it('renders buyer and agent details in both sections, with optional performance and no links', async () => {
  (global.fetch as jest.Mock).mockResolvedValue(completion({ summary, request: request.replace(/,/g, ''), evidence }));
  const { subject, html, text } = await buildMcReferralReportEmail(input);
  expect(subject).toBe('Your weekly referral update | December 14, 2026');
  expect(html).toContain('https://referrio.app/brand/email-wordmark.png');
  expect(html).not.toMatch(/<a\b|<button|href=|mailto:|tel:|localhost|false|undefined/i);
  expect(text).not.toMatch(/https?:|www\./i);
  const visible = html.replace(/<[^>]*>/g, '');
  expect(visible).toContain('David Martinez·303-555-0141·david@example.com');
  expect(visible).toContain('Nina &amp; Chris·970-555-0152nina@example.com');
  expect(text).toContain('2 open referrals · 1 updated last week · 1 closing within 14 days');
  expect(text).toContain(request);
  expect(text).toContain('David Martinez · 303-555-0141 · david@example.com\nActive Lead');
  expect(text).toContain('Nina & Chris · 970-555-0152 · nina@example.com\nUnder Contract');
  expect(html).toContain('compare monthly payments at <strong>$425,000</strong>');
  for (const body of [text, html]) {
    expect(body).toContain('Good morning, Chris. Here’s what changed for your buyers last week.');
    expect(body).toMatch(/updated last week/i);
    expect(body).not.toMatch(/this week/i);
    expect(body).toContain('Dec 13');
    expect(body).toContain('Active Lead');
    expect(body).toContain(summary);
    expect(body).toMatch(/David Martinez[\s\S]*303-555-0141[\s\S]*david@example\.com[\s\S]*Amanda Wilson/);
    expect(body).toMatch(/Nina[\s\S]*970-555-0152[\s\S]*nina@example\.com[\s\S]*Laura Chen/);
    expect(body).toContain('Amanda Wilson');
    expect(body).toContain('amanda@example.com');
    expect(body).toContain('720-555-0138');
    expect(body).toContain('Laura Chen');
    expect(body).toContain('laura@example.com');
    expect(body).toContain('303-555-0123');
    expect(body.indexOf('Recent activity')).toBeLessThan(body.indexOf('No changes last week'));
    expect(body.indexOf('No changes last week')).toBeLessThan(body.indexOf('Nina'));
    expect(body).toContain('Closing Dec 28');
    expect(body).toContain('Your month so far');
    expect(body).toContain('Dec 1–14, 2026');
    expect(body).not.toMatch(/Private note|Unchanged note|Cobwr|123-45|private\.example|012345/);
  }
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const options = (global.fetch as jest.Mock).mock.calls[0][1];
  const sent = JSON.parse(options.body).messages[1].content;
  expect(sent).toContain('toured four homes in Parker');
  expect(sent).toContain(evidence);
  expect(sent).not.toMatch(/Private note|Unchanged note|Cobwr|Taylor|123-45|1234 Main|example|012345|555-|Wilson|Nina|Martinez/);
  expect(options.signal).toBeInstanceOf(AbortSignal);
});

it.each([true, false])('omits missing and invalid buyer details without losing the agent (changed=%s)', async changed => {
  const referrals = [
    { ...buyer, changed, notes: [], borrowerEmail: null },
    { ...other, changed, notes: [], borrowerPhone: null },
    { ...buyer, changed, notes: [], id: '3', borrower: 'Pat Lee', borrowerPhone: '123', borrowerEmail: 'bad address' },
  ];
  const { html, text } = await buildMcReferralReportEmail({ ...input, referrals });
  expect(text).toContain('David Martinez · 303-555-0141\nActive Lead');
  expect(text).toContain('Nina & Chris · nina@example.com\nUnder Contract');
  expect(text).toContain('Pat Lee\nActive Lead');
  for (const body of [html, text]) {
    expect(body).toContain('303-555-0141');
    expect(body).toContain('nina@example.com');
    expect(body).not.toMatch(/david@example\.com|970-555-0152|bad address|Buyer 123|undefined|null/);
    expect(body.split('Pat Lee')[1]).toContain('amanda@example.com');
  }
});

it.each(['no key', 'no response', 'invalid', 'incomplete', 'link', 'unsupported price', 'contact'])(
  'falls back to dated stage and contact information without disclosing raw notes (%s)',
  async reason => {
    if (reason === 'no key') delete process.env.OPENAI_API_KEY;
    const fetchMock = global.fetch as jest.Mock;
    if (reason === 'no response') fetchMock.mockRejectedValue(new Error('timeout'));
    if (reason === 'invalid') fetchMock.mockResolvedValue(completion({ wrong: true }));
    if (reason === 'incomplete') fetchMock.mockResolvedValue(completion({ summary: 'Unsafe' }, 'length'));
    if (reason === 'link') fetchMock.mockResolvedValue(completion({ summary: 'Unsafe go to example.net' }));
    if (reason === 'contact') fetchMock.mockResolvedValue(completion({ summary: 'Unsafe use 720-555-0111' }));
    if (reason === 'unsupported price') fetchMock.mockResolvedValue(completion({ summary: 'Unsafe $785,000' }));
    const { html, text } = await buildMcReferralReportEmail({ ...input, metrics: null });
    for (const body of [html, text]) {
      expect(body).not.toMatch(/Unsafe|toured four|Private note|David asked|Your month so far/);
      expect(body).toContain('David Martinez');
      expect(body).toContain('Active Lead');
      expect(body).toContain('Dec 13');
      expect(body).toContain('amanda@example.com');
    }
    if (reason === 'no key') expect(fetchMock).not.toHaveBeenCalled();
  },
);

it('omits ungrounded requests and uses only the newest note for evidence', async () => {
  const newer = { content: 'David is still considering two homes in Parker.', createdAt: now };
  (global.fetch as jest.Mock).mockResolvedValue(completion({ summary, request, evidence }));
  const { text, html } = await buildMcReferralReportEmail({
    ...input, referrals: [{ ...buyer, notes: [...buyer.notes, newer] }],
  });
  expect(text).toContain(summary);
  expect(text).not.toContain(request);
  expect(html).not.toContain('compare monthly payments');
});

it('does not request a summary for hidden, prior-period or contact-only notes', async () => {
  const notes = [hidden, { createdAt: new Date('2026-12-01'), content: evidence }, { createdAt: now, content: 'CobwrLast: Secret' }];
  const { html, text, subject } = await buildMcReferralReportEmail({
    ...input, cadence: 'daily', referrals: [{ ...buyer, notes, agent: null, borrower: '<Buyer> & Co' }],
  });
  expect(subject).toContain('daily');
  expect(global.fetch).not.toHaveBeenCalled();
  expect(text).toContain('Agent not assigned');
  expect(html).toContain('&lt;Buyer&gt; &amp; Co');
  expect(html).not.toMatch(/Private|Cobwr|Secret|No changes|David asked/);
});

it('renders metrics for an empty list and uses Mountain calendar boundaries', async () => {
  const { html, text, subject } = await buildMcReferralReportEmail({
    ...input, cadence: 'one-time', now: new Date('2027-01-01T02:00:00Z'), referrals: [],
  });
  expect(subject).toBe('Your referral update | December 31, 2026');
  expect(html).toContain('Dec 1–31, 2026');
  expect(text).toContain('5 new referrals · 3 new contracts · 2 closings');
  expect(text).toContain('You have no open referrals to report.');
  expect(text).not.toMatch(/Recent activity|No changes/);
  expect(global.fetch).not.toHaveBeenCalled();
});

it.each([
  ['2027-01-01T14:00:00Z', 'Dec 1–31, 2026'],
  ['2027-01-01T02:00:00Z', 'Nov 1–30, 2026'],
  ['2028-03-01T14:00:00Z', 'Feb 1–29, 2028'],
])('labels the previous Mountain calendar month for monthly delivery on %s', async (date, period) => {
  const { html, text, subject } = await buildMcReferralReportEmail({
    ...input, cadence: 'monthly', now: new Date(date), referrals: [],
  });
  expect(subject).toContain('Your monthly referral update');
  for (const body of [html, text]) {
    expect(body).toContain('Last month');
    expect(body).toContain(period);
    expect(body).not.toContain('Your month so far');
  }
});
