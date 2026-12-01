/** @jest-environment node */
import { createHmac } from 'node:crypto';
import { readFirstCallReport } from '@/lib/server/fub-first-call-report';
import { readConfirmedHandoffs } from '@/lib/server/fub-confirmed-handoffs';
jest.mock('@/lib/server/fub-confirmed-handoffs', () => ({ readConfirmedHandoffs: jest.fn() }));
jest.mock('@/lib/intelligence/remote', () => ({ ...jest.requireActual('@/lib/intelligence/remote'), resolveProtectionToken: async () => null }));
const originalEnv = process.env;
const originalFetch = global.fetch;
const readAt = '2026-11-25T17:30:00Z';

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...originalEnv };
  delete process.env.REFERRIO_SOP_URL;
  delete process.env.REFERRIO_FIRST_CALL_PREVIEW_URL;
  process.env.REFERRIO_INTELLIGENCE_URL = 'https://example.test/api/integration/referrio/customer';
  process.env.REFERRIO_SOP_SECRET = 'test-secret';
  process.env.REFERRIO_FUB_ACCOUNT_ID = '1846967076';
  (readConfirmedHandoffs as jest.Mock).mockResolvedValue([]);
  global.fetch = jest.fn(async () => Response.json({ readAt, rows: [] }));
});

afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
});

test('sends the confirmed agent IDs and observation window inside the signed request', async () => {
  const handoffs = [{ personId: 111, agentId: 9, at: readAt, beganAt: readAt }];
  (readConfirmedHandoffs as jest.Mock).mockResolvedValue(handoffs);
  process.env.REFERRIO_INTELLIGENCE_URL = 'https://example.test/api/integration/referrio/customer';
  process.env.REFERRIO_SOP_SECRET = 'test-secret';
  process.env.REFERRIO_FUB_ACCOUNT_ID = '1846967076';
  const send = jest.fn(async () => new Response(JSON.stringify({ readAt, rows: [] })));
  global.fetch = send;
  try {
    await expect(readFirstCallReport(7, readAt)).resolves.toEqual({ readAt, rows: [] });
    expect(readConfirmedHandoffs).toHaveBeenCalledWith(7,readAt);
    const [url, options] = (send.mock.calls as unknown as [URL, RequestInit][])[0];
    expect(url.pathname).toBe('/api/integration/referrio/first-calls');
    const body = String(options.body);
    expect(JSON.parse(body)).toEqual(expect.objectContaining({ handoffs, days:7, readAt, organization:'AHA' }));
    expect(options.headers).toEqual(expect.objectContaining({
      'x-referrio-signature':createHmac('sha256','test-secret').update('referrio-first-calls-v1\n').update(body).digest('hex'),
    }));
  } finally {
    global.fetch = originalFetch;
  }
});

test('uses the SOP URL for timing while keeping the customer integration URL unchanged', async () => {
  process.env.REFERRIO_SOP_URL = 'https://sop.example.test/api/integration/referrio/customer';
  await readFirstCallReport(7, readAt);
  const [url] = (global.fetch as jest.Mock).mock.calls[0] as [URL];
  expect(url.toString()).toBe('https://sop.example.test/api/integration/referrio/first-calls');
  expect(process.env.REFERRIO_INTELLIGENCE_URL).toBe('https://example.test/api/integration/referrio/customer');
});

test('keeps the explicit first-call preview override ahead of the SOP URL', async () => {
  process.env.VERCEL_ENV = 'preview';
  process.env.REFERRIO_SOP_URL = 'https://sop.example.test/api/integration/referrio/customer';
  process.env.REFERRIO_FIRST_CALL_PREVIEW_URL = 'https://timing.example.test/api/integration/referrio/customer';
  await readFirstCallReport(7, readAt);
  const [url] = (global.fetch as jest.Mock).mock.calls[0] as [URL];
  expect(url.hostname).toBe('timing.example.test');
});

test('fails closed on an invalid SOP URL without falling back or reading handoffs', async () => {
  process.env.REFERRIO_SOP_URL = 'https://sop.example.test/wrong-path';
  await expect(readFirstCallReport(7, readAt)).rejects.toThrow('Missing timing connection.');
  expect(global.fetch).not.toHaveBeenCalled();
  expect(readConfirmedHandoffs).not.toHaveBeenCalled();
});
