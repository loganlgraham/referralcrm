/** @jest-environment node */
import { GET, POST } from '@/app/api/request-agent-change/route';
import { connectMongo } from '@/lib/mongoose';
import { buildReassignmentLink } from '@/lib/server/duplicate-reassignment-link';
import { requestAgentChange } from '@/lib/server/inbound-duplicates';

jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/lib/server/inbound-duplicates', () => ({ requestAgentChange: jest.fn() }));

const reviewId = '61fede7e5bcd2e1142ae8df3';
const originalEnv = process.env;
const endpoint = 'https://referrio.app/api/request-agent-change';

beforeEach(() => {
  jest.resetAllMocks();
  process.env = {
    ...originalEnv,
    CONTACT_ACTION_SECRET: 'test-signing-secret',
    NEXTAUTH_URL: 'http://localhost:3000',
  };
});

afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

function submit(token: string, confirm = 'yes') {
  return POST(
    new Request(endpoint, { method: 'POST', body: new URLSearchParams({ token, confirm }) }),
  );
}

it('displays a confirmation on link previews and only sends after a confirmed POST', async () => {
  const link = buildReassignmentLink(reviewId);
  expect(link).toMatch(/^https:\/\/referrio\.app\/api\/request-agent-change\?token=/);
  const preview = GET(new Request(link));
  expect(preview.status).toBe(200);
  expect(preview.headers.get('cache-control')).toContain('no-store');
  const body = await preview.text();
  expect(body).toContain('<form method="post"');
  expect(body).toContain('name="confirm" value="yes"');
  const token = body.match(/name="token" value="([^"]+)"/)?.[1] ?? '';
  expect(token).toBe(new URL(link).searchParams.get('token'));
  expect((await submit(token, '')).status).toBe(410);
  expect(connectMongo).not.toHaveBeenCalled();
  expect(requestAgentChange).not.toHaveBeenCalled();
  jest
    .mocked(requestAgentChange)
    .mockResolvedValueOnce('requested')
    .mockResolvedValueOnce('already_requested');
  expect(await (await submit(token)).text()).toContain('Request sent');
  expect(requestAgentChange).toHaveBeenCalledWith(reviewId);
  expect(await (await submit(token)).text()).toContain('Request already received');
});

it('rejects altered, expired or unsigned tokens before accessing any records', async () => {
  const link = buildReassignmentLink(reviewId);
  const token = new URL(link).searchParams.get('token')!;
  for (const bad of [
    '',
    token.replace(reviewId, 'a'.repeat(24)),
    token + 'a',
    token.replace(/\.\d+\./, '.9999999999999.'),
  ]) {
    expect((await submit(bad)).status).toBe(410);
  }
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 86_400_000);
  expect(GET(new Request(link)).status).toBe(410);
  expect((await submit(token)).status).toBe(410);
  expect(connectMongo).not.toHaveBeenCalled();
  expect(requestAgentChange).not.toHaveBeenCalled();
});

it('fails closed without a signing secret and handles requests that can no longer be made', async () => {
  delete process.env.CONTACT_ACTION_SECRET;
  process.env.NEXTAUTH_SECRET = 'test-fallback';
  const token = new URL(buildReassignmentLink(reviewId)).searchParams.get('token')!;
  jest.mocked(requestAgentChange).mockResolvedValueOnce('unavailable');
  expect((await submit(token)).status).toBe(410);
  expect(requestAgentChange).toHaveBeenCalledTimes(1);
  delete process.env.NEXTAUTH_SECRET;
  delete process.env.AUTH_SECRET;
  expect(() => buildReassignmentLink(reviewId)).toThrow();
  expect((await submit(token)).status).toBe(410);
  expect(requestAgentChange).toHaveBeenCalledTimes(1);
});

it('offers a retry without reporting success if the service fails', async () => {
  const token = new URL(buildReassignmentLink(reviewId)).searchParams.get('token')!;
  jest.mocked(requestAgentChange).mockRejectedValueOnce(new Error('Unavailable'));
  const response = await submit(token);
  expect(response.status).toBe(503);
  expect(await response.text()).toContain(`value="${token}"`);
});
