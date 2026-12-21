/** @jest-environment node */
import { generateMarketSummary } from '@/lib/aiSummary';
import { extractInboundEmailFieldsWithAI } from '@/lib/server/inbound-email-ai-parser';
import { inferStateFromPostalCode } from '@/utils/location';

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, OPENAI_API_KEY: 'test-key' });
  delete process.env.OPENAI_MODEL;
});

afterEach(() => jest.restoreAllMocks());

function completion(content: string) {
  return Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });
}

it('uses Luna and keeps the full 12-token allowance available for a state lookup', async () => {
  const network = jest.spyOn(global, 'fetch').mockResolvedValue(completion('CO'));
  expect(await inferStateFromPostalCode('80202')).toBe('CO');
  const body = JSON.parse(String(network.mock.calls[0][1]?.body));
  expect(body).toMatchObject({
    model: 'gpt-6-luna', reasoning_effort: 'none', temperature: 0, max_completion_tokens: 12, store: false,
  });
  expect(body).not.toHaveProperty('max_tokens');
});

it('falls back to Luna for a blank setting and retains the referral intake schema', async () => {
  process.env.OPENAI_MODEL = '   ';
  const network = jest.spyOn(global, 'fetch').mockResolvedValue(completion('{"firstName":"Sam"}'));
  expect(await extractInboundEmailFieldsWithAI({ text: 'Buyer is Sam', to: [] })).toEqual({ first: 'Sam' });
  expect(JSON.parse(String(network.mock.calls[0][1]?.body))).toMatchObject({
    model: 'gpt-6-luna', reasoning_effort: 'none', store: false,
    response_format: { type: 'json_schema', json_schema: { name: 'inbound_email_referral_fields' } },
  });
});

it('applies one server override to both the OpenAI SDK and direct requests', async () => {
  process.env.OPENAI_MODEL = '  test-chat-model  ';
  const network = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(completion('Supply rose.'))
    .mockResolvedValueOnce(completion('{"zipCodes":["02108"]}'));

  expect(await generateMarketSummary(['More homes for sale'])).toBe('Supply rose.');
  expect(await extractInboundEmailFieldsWithAI({ text: 'Looking in 02108', to: [] }))
    .toEqual({ ziplookingin: '02108' });

  const requests = network.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
  expect(requests).toMatchObject([
    { model: 'test-chat-model', reasoning_effort: 'none', temperature: 0.4, max_completion_tokens: 16_384, store: false },
    { model: 'test-chat-model', reasoning_effort: 'none', temperature: 0, max_completion_tokens: 16_384, store: false },
  ]);
});
