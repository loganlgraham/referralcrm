/** @jest-environment node */
import { Types } from 'mongoose';

import { GET } from '@/app/api/referrals/[id]/suggest-agent/route';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

jest.mock('@/lib/auth', () => ({ getCurrentSession: async () => ({ user: { role: 'admin' } }) }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/agent', () => ({ Agent: { find: jest.fn() } }));
jest.mock('@/models/referral', () => ({ Referral: { findById: jest.fn(), find: jest.fn() } }));
jest.mock('@/models/payment', () => ({ Payment: { aggregate: jest.fn() } }));
jest.mock('@/utils/location', () => ({ expandZipCodesBy25Miles: async (zips: string[]) => zips }));

const first = new Types.ObjectId();
const second = new Types.ObjectId();
const other = new Types.ObjectId();
const referralId = new Types.ObjectId();
const target = String(new Types.ObjectId());

async function suggest(referrals: object[], payments: object[]) {
  const agents = [
    { _id: first, name: 'First Agent', closingRatePercentage: 12 },
    { _id: second, name: 'Second Agent', closingRatePercentage: 21 },
  ];
  (Referral.findById as jest.Mock).mockReturnValue({
    populate() { return this; },
    select: async () => ({ org: 'AHA', lookingInZip: '80202' }),
  });
  (Agent.find as jest.Mock).mockReturnValue({
    select() { return this; },
    limit() { return this; },
    lean: async () => agents,
  });
  (Referral.find as jest.Mock).mockReturnValue({ select: () => ({ lean: async () => referrals }) });
  (Payment.aggregate as jest.Mock).mockResolvedValue(payments);
  const content = JSON.stringify({ rankedAgents: [{ agentId: String(second), reason: 'Coverage' }] });
  const model = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ choices: [{ message: { content } }] }));
  const response = await GET(new Request('https://example.test/suggest'), { params: { id: target } });
  expect(await response.json()).toEqual({ agentId: String(second), name: 'Second Agent', reason: 'Coverage' });
  const body = JSON.parse(String(model.mock.calls[0][1]?.body));
  return JSON.parse(body.messages[1].content).agents;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(process, 'env', { ...process.env, OPENAI_API_KEY: 'test-key' });
});
afterEach(() => jest.restoreAllMocks());

it('uses only eligible payments from undeleted referrals and ignores the referral status', async () => {
  const agents = await suggest([{ _id: referralId, assignedAgent: first, status: 'Closed' }], []);
  expect(Referral.find).toHaveBeenCalledWith({
    deletedAt: null,
    $or: ['assignedAgent', 'buySideAgent', 'sellSideAgent'].map(field => ({ [field]: { $in: [first, second] } })),
  });
  expect(Payment.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
    { $match: {
      status: { $in: ['closed', 'payment_sent', 'paid'] },
      agentId: { $in: [first, second, null] },
      agentAttribution: { $ne: 'OUTSIDE_AGENT' },
      usedAssignedAgent: { $ne: false },
    } },
    { $match: expect.objectContaining({ 'referral.deletedAt': null }) },
  ]));
  expect(agents[0]).toMatchObject({ closeRate: 0, averageClosedPriceCents: 0 });
  expect(agents[1]).toMatchObject({ closeRate: 21, averageClosedPriceCents: 0 });
});

it('counts a referral once per agent while averaging each priced deal on the correct side', async () => {
  const referral = { assignedAgent: first, buySideAgent: first, sellSideAgent: first, clientType: 'Both' };
  const agents = await suggest([
    { ...referral, _id: referralId, status: 'Under Contract' },
    { _id: new Types.ObjectId(), assignedAgent: first },
  ], [
    { referralId, referral, side: 'buy', contractPriceCents: 40_000_000 },
    { referralId, referral, side: 'sell', contractPriceCents: 50_000_000 },
    { referralId, referral, side: 'buy', agentId: other, contractPriceCents: 99_000_000 },
  ]);
  expect(agents[0]).toMatchObject({ closeRate: 50, averageClosedPriceCents: 45_000_000 });
  expect(agents[1]).toMatchObject({ closeRate: 21, averageClosedPriceCents: 0 });
});

it('credits the recorded agent after reassignment and resolves missing agent IDs by side', async () => {
  const referral = { assignedAgent: first, buySideAgent: first, sellSideAgent: second, clientType: 'Both', closedPriceCents: 90_000_000 };
  const reassigned = { assignedAgent: first, closedPriceCents: 52_000_000 };
  const previousId = new Types.ObjectId();
  const agents = await suggest([
    { _id: referralId, ...referral },
    { _id: previousId, ...reassigned },
  ], [
    { referralId, referral, agentId: null, side: 'sell' },
    { referralId: previousId, referral: reassigned, agentId: second, side: 'buy' },
  ]);
  expect(agents[0]).toMatchObject({ closeRate: 0, averageClosedPriceCents: 0 });
  expect(agents[1]).toMatchObject({ closeRate: 100, averageClosedPriceCents: 52_000_000 });
});
