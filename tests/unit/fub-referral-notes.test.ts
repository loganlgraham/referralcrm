/** @jest-environment node */
import { buildReferralNotesSummary, summarizeFubReferralNotes } from '@/lib/server/fub-referral-notes';

const originalFetch = global.fetch;
const originalApiKey = process.env.OPENAI_API_KEY;

beforeEach(() => {
  process.env.OPENAI_API_KEY = 'test-key';
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalApiKey;
});

it('summarizes every agent-visible note and never submits hidden notes to the model', async () => {
  const note = buildReferralNotesSummary('ref-1', [
    { content: 'Private finances', authorName: 'Secret author', hiddenFromAgent: true },
    { content: 'Looking in Denver', createdAt: '2026-12-01T16:00:00Z', authorName: 'Kristen' },
    { content: 'Now looking in Aurora', createdAt: '2026-12-04T16:00:00Z', hiddenFromMc: true },
    { content: '  Call after 5 pm  \n\n\n  Prefers texts  ', hiddenFromAgent: false },
  ]);
  expect(note.body).not.toMatch(/Private|Secret/);
  expect(note.body.indexOf('Now looking')).toBeLessThan(note.body.indexOf('Looking in Denver'));
  expect(note.body).toContain('Call after 5 pm\n\nPrefers texts');
  (global.fetch as jest.Mock).mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: '  • Now looking in Aurora.\n• Prefers texts; call after 5 pm.  ' } }],
  }));
  const result = await summarizeFubReferralNotes(note, 'Taylor Client');
  const request = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  expect(JSON.parse(request.messages[1].content)).toEqual({ clientName: 'Taylor Client', notes: note.body });
  expect(request.messages[1].content).toContain('Looking in Denver');
  expect(request.messages[1].content).not.toMatch(/Private|Secret/);
  expect(result).toEqual({
    key: 'referrio-notes-summary:ref-1', label: 'Referrio notes summary',
    body: '• Now looking in Aurora.\n• Prefers texts; call after 5 pm.',
  });
  expect((global.fetch as jest.Mock).mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});

it.each(['Taylor Client', null, '   '])('separates Kristen Truong as the note author from client identity %p', async clientName => {
  const note = buildReferralNotesSummary('ref-1', [{
    content: 'Client is looking to buy a home and needs assistance with a FSBO contract.',
    authorName: 'Kristen Truong',
    createdAt: '2026-12-08T21:00:00Z',
  }]);
  expect(note.body).toBe('Note date: Dec 8, 2026\nNote author: Kristen Truong\n• Client is looking to buy a home and needs assistance with a FSBO contract.');
  (global.fetch as jest.Mock).mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: '• Kristen Truong noted that the client needs help with a FSBO contract.' } }],
  }));

  await summarizeFubReferralNotes(note, clientName);
  const request = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  expect(JSON.parse(request.messages[1].content)).toEqual({
    clientName: clientName?.trim() || null,
    notes: note.body,
  });
  expect(request.messages[0].content).toContain("the only source for the client's name");
  expect(request.messages[0].content).toContain('"Note author" identifies the person who wrote a note, not the client.');
  expect(request.messages[0].content).toContain('If it is missing, refer to "the client" without guessing a name.');
});

it('keeps authorship explicit in the fallback when no date or client name is available', async () => {
  delete process.env.OPENAI_API_KEY;
  const note = buildReferralNotesSummary('ref-1', [{
    content: 'Client needs help with a FSBO contract.',
    authorName: '  Kristen Truong  ',
  }]);
  await expect(summarizeFubReferralNotes(note, null)).resolves.toMatchObject({
    body: 'Note author: Kristen Truong\n• Client needs help with a FSBO contract.',
  });
  expect(global.fetch).not.toHaveBeenCalled();
});

it('expands completed CTE logs before summarizing and rejects a client label in the reply', async () => {
  const note = buildReferralNotesSummary('ref-1', [
    { content: 'CTE buyer. No reply.', authorName: 'Taylor' },
    { content: 'I CTE’d the client.', authorName: 'Jo' },
  ]);
  (global.fetch as jest.Mock).mockResolvedValue(Response.json({
    choices: [{ finish_reason: 'stop', message: { content: '• Casey was noted as a CTE buyer with no reply.' } }],
  }));
  const result = await summarizeFubReferralNotes(note, 'Casey');
  const request = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  const notes = 'Note author: Taylor\n• Called, texted, and emailed the buyer. No reply.\n\n' +
    'Note author: Jo\n• I called, texted, and emailed the client.';
  expect(JSON.parse(request.messages[1].content)).toEqual({ clientName: 'Casey', notes });
  expect(result).toEqual({ ...note, body: notes });
});

it('leaves future, requested and negated outreach intact', async () => {
  const note = buildReferralNotesSummary('ref-1', [
    { content: 'CTE buyer tomorrow.' }, { content: 'Please CTE buyer.' },
    { content: 'I did not CTE buyer.' }, { content: 'Plan for Friday:\nCTE buyer.' },
  ]);
  (global.fetch as jest.Mock).mockResolvedValue(Response.json({}, { status: 503 }));
  await expect(summarizeFubReferralNotes(note, 'Casey')).resolves.toEqual(note);
  const request = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
  expect(JSON.parse(request.messages[1].content).notes).toBe(note.body);
});

it.each([undefined, [], [{ content: 'Hidden', hiddenFromAgent: true }, { content: '   ' }]])(
  'keeps an explicit empty summary note without making a model request', async notes => {
    const note = buildReferralNotesSummary('ref-1', notes);
    await expect(summarizeFubReferralNotes(note, 'Taylor Client')).resolves.toEqual(note);
    expect(note.body).toBe('No shared notes were available when this referral was sent.');
    expect(global.fetch).not.toHaveBeenCalled();
  },
);

it('preserves all visible notes when AI is not configured or the history is too long', async () => {
  const note = buildReferralNotesSummary('ref-1', [{ content: 'Call tomorrow', createdAt: 'invalid' }]);
  delete process.env.OPENAI_API_KEY;
  await expect(summarizeFubReferralNotes(note, 'Taylor Client')).resolves.toEqual(note);
  expect(note.body).toBe('• Call tomorrow');
  process.env.OPENAI_API_KEY = 'test-key';
  const longNote = buildReferralNotesSummary('ref-1', [{ content: 'Fact '.repeat(10_000) }]);
  await expect(summarizeFubReferralNotes(longNote, 'Taylor Client')).resolves.toEqual(longNote);
  expect(longNote.body.length).toBeGreaterThan(48_000);
  expect(global.fetch).not.toHaveBeenCalled();
});

it.each([
  { finish_reason: 'length', message: { content: 'Incomplete' } },
  { finish_reason: 'stop', message: { content: ' ' } },
  { finish_reason: 'stop', message: { content: null } },
])('falls back to all notes instead of using incomplete or empty output', async choice => {
  const note = buildReferralNotesSummary('ref-1', [{ content: 'Do not lose this fact' }]);
  (global.fetch as jest.Mock).mockResolvedValue(Response.json({ choices: [choice] }));
  await expect(summarizeFubReferralNotes(note, 'Taylor Client')).resolves.toEqual(note);
});

it('falls back to the tidy source notes on an API error or timeout', async () => {
  const note = buildReferralNotesSummary('ref-1', [{ content: 'Keep the appointment' }]);
  (global.fetch as jest.Mock).mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockRejectedValueOnce(new Error('timeout'));
  await expect(summarizeFubReferralNotes(note, 'Taylor Client')).resolves.toEqual(note);
  await expect(summarizeFubReferralNotes(note, 'Taylor Client')).resolves.toEqual(note);
});
