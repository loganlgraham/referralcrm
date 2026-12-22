/** @jest-environment node */
import { NextRequest } from 'next/server';

import { POST as assist } from '@/app/api/imports/assist/route';
import { POST as submit } from '@/app/api/imports/route';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ getCurrentSession: async () => ({ user: { role: 'admin' } }) }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, OPENAI_API_KEY: 'test-key' });
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  for (const model of [Agent, Referral, Payment, LenderMC]) {
    jest.spyOn(model, 'insertMany').mockImplementation(async documents => {
      if (!Array.isArray(documents)) throw new Error('Expected a batch');
      return documents;
    });
  }
});
afterEach(() => jest.restoreAllMocks());

async function review(entity: string, rows: Record<string, string>[], reply: object, finish = 'stop') {
  jest.mocked(fetch).mockResolvedValueOnce(Response.json({
    choices: [{ finish_reason: finish, message: { content: JSON.stringify(reply) } }],
  }));
  return assist(new Request('https://example.test/api/imports/assist', {
    method: 'POST', body: JSON.stringify({ entity, headers: Object.keys(rows[0]), rows }),
  }));
}

async function confirm(entity: string, mapping: Record<string, string>, csv: string) {
  const form = new FormData();
  form.set('file', new File([csv], 'test.csv', { type: 'text/csv' }));
  form.set('entity', entity);
  form.set('mapping', JSON.stringify(mapping));
  return submit(new NextRequest('https://example.test/api/imports', { method: 'POST', body: form }));
}

it('keeps useful mappings when a model returns arrays, ignores unknown fields and formats the original phone', async () => {
  const input = { Name: 'Casey Sample', Mobile: '13035550148', State: 'CO', ZIP: '80202', Extras: '' };
  const response = await review('Agent', [input], {
    mappingSuggestions: { Name: 'name', Mobile: 'phone', State: 'statesLicensed', ZIP: 'zipCoverage', Extras: 'admin', Unknown: 'email' },
    standardizedRows: [{ name: 'Casey Sample', phone: '+13035550999', statesLicensed: ['CO'], zipCoverage: ['80202'] }],
  });
  expect(await response.json()).toMatchObject({
    mappingSuggestions: { Name: 'name', Mobile: 'phone', State: 'statesLicensed', ZIP: 'zipCoverage' },
    standardizedRows: [{ ...input, Mobile: '303-555-0148' }],
  });
});

it('keeps malformed contacts for review and maps a one-based final row to the right sample', async () => {
  const response = await review('Referral', [{ Mobile: '(303) 555-0148' }, { Mobile: '123' }], {
    mappingSuggestions: { Mobile: 'borrowerPhone' },
    rowIssues: [{ rowIndex: 2, message: 'Incomplete' }],
    standardizedRows: [{ borrowerPhone: '+13035550148' }, { borrowerPhone: '3035550199' }],
  });
  expect(await response.json()).toMatchObject({
    standardizedRows: [{ Mobile: '303-555-0148' }, { Mobile: '123' }],
    rowIssues: [{ rowIndex: 1, message: 'Incomplete' }],
  });
});

it('accepts normalized addresses under the matched field, but keeps the loan number from the source', async () => {
  const response = await review('Referral', [{ Street: '12 sample st', ID: '00001234567' }], {
    mappingSuggestions: { Street: 'borrowerCurrentAddress', ID: 'loanFileNumber' },
    standardizedRows: [{ borrowerCurrentAddress: '12 Sample St', loanFileNumber: 1234567 }],
  });
  expect((await response.json()).standardizedRows).toEqual([{ Street: '12 Sample St', ID: '00001234567' }]);
});

it('reports truncated analysis instead of claiming the file had no issues', async () => {
  expect((await review('Deal', [{ Amount: '1200' }], {}, 'length')).status).toBe(502);
});

it('passes approved referral contact fields to the borrower schema and preserves leading zeros', async () => {
  const response = await confirm('Referral', {
    Name: 'borrowerName', Email: 'borrowerEmail', Mobile: 'borrowerPhone', ZIP: 'lookingInZip',
    Type: 'clientType', File: 'loanFileNumber',
  }, 'Name,Email,Mobile,ZIP,Type,File\nCasey Sample,casey@example.com,13035550148,02108,Buyer,00001234567');
  expect(await response.json()).toEqual({ imported: 1, skipped: 0 });
  const doc = (Referral.insertMany as jest.Mock).mock.calls[0][0][0];
  expect(doc).toMatchObject({
    borrower: { name: 'Casey Sample', email: 'casey@example.com', phone: '303-555-0148', phoneDigits: '3035550148' },
    lookingInZip: '02108', loanFileNumber: '00001234567',
  });
  expect(new Referral(doc).validateSync()).toBeUndefined();
});

it.each([
  ['Buyer', 'buy', 'Active Lead', 'New Lead'],
  ['Seller', 'sell', 'New Lead', 'Active Lead'],
])('applies the imported status to the correct side for a %s', async (type, dealSide, buyStatus, sellStatus) => {
  await confirm('Referral', { Type: 'clientType', Status: 'status' }, 'Type,Status\n' + type + ',Active Lead');
  const row = new Referral((Referral.insertMany as jest.Mock).mock.calls[0][0][0]);
  expect(row.toObject()).toMatchObject({ status: 'Active Lead', dealSide, buyStatus, sellStatus });
});

it('uses the wizard labels and keeps the original approved values for the remaining import types', async () => {
  await confirm('Mortgage Consultant', { Name: 'name', Phone: 'phone' }, 'Name,Phone\nDemo,3035550148');
  expect(LenderMC.insertMany).toHaveBeenCalledWith([{ name: 'Demo', phone: '303-555-0148' }], { ordered: false });
  await confirm('Deal', { Amount: 'expectedAmountCents' }, 'Amount\n500000');
  expect(Payment.insertMany).toHaveBeenCalledWith([{ expectedAmountCents: '500000' }], { ordered: false });
  await confirm('Agent', { ZIP: 'zipCoverage' }, 'ZIP\n"02108, 02109"');
  expect(Agent.insertMany).toHaveBeenCalledWith([{ zipCoverage: ['02108','02109'] }], { ordered: false });
});

it('does not report a failed or partial insert as full success', async () => {
  (Agent.insertMany as jest.Mock).mockRejectedValueOnce({ result: { insertedCount: 1 } }).mockRejectedValueOnce(new Error('failed'));
  const run = () => confirm('Agent', { Name: 'name' }, 'Name\nCasey\nTaylor');
  expect(await (await run()).json()).toEqual({ imported: 1, skipped: 1 });
  expect((await run()).status).toBe(500);
});
