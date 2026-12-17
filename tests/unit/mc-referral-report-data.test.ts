/** @jest-environment node */
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';

import { loadMcReferralReportData } from '@/lib/server/mc-referral-report-data';
import { Activity } from '@/models/activity';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { Referral } from '@/models/referral';

let mongo: MongoMemoryServer;
const lender = new Types.ObjectId();
const agent = new Types.ObjectId();
const other = new Types.ObjectId();
const old = new Date('2026-11-24T15:00:00Z');
const since = new Date('2026-12-07T14:00:00Z');
const recent = new Date('2026-12-11T20:00:00Z');
const now = new Date('2026-12-14T14:00:00Z');
const run = (includeMetrics = true) => loadMcReferralReportData({ mcId: String(lender), now, since, includeMetrics });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Agent.collection.insertMany([
    { _id: agent, name: 'Jordan Agent', email: 'jordan@example.com', phone: '+1 (303) 555-0102' },
    { _id: other, name: 'Sale agent', email: 'sale@example.com' },
  ]);
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all([Referral.deleteMany({}), Payment.deleteMany({}), Activity.deleteMany({})]);
});

async function add(name: string, fields: object = {}, deals: object[] = []) {
  const _id = new Types.ObjectId();
  await Referral.collection.insertOne({
    _id, borrower: { name, email: String(_id) + '@example.com' }, lender, clientType: 'Buyer',
    createdAt: old, status: 'Active Lead', statusLastUpdated: old, buyStatus: 'New Lead', ...fields,
  });
  if (deals.length) {
    await Payment.collection.insertMany(deals.map(deal => ({
      referralId: _id, side: 'buy', status: 'under_contract', usedAfc: true, underContractDate: recent, ...deal,
    })));
  }
  return _id;
}

it('reports the current MC’s full open list, newest first, without private notes or private activity signals', async () => {
  const buyer = await add('Recent', {
    borrower: { name: 'Recent', phone: '+1 (720) 555-0123', email: ' recent@example.com ' },
    assignedAgent: agent, initialNotes: 'Private initial note', updatedAt: now,
    notes: [
      { content: 'Older plan', createdAt: old },
      { content: 'New plan', hiddenFromMc: false, hiddenFromAgent: true, createdAt: recent, emailedTargets: [] },
      { content: 'Private note', hiddenFromMc: true, createdAt: now },
    ],
  });
  await add('Unchanged', {
    borrower: { name: 'Unchanged', phone: '9705550134', email: 'unchanged@example.com' },
    updatedAt: now, notes: [{ content: 'Private only', hiddenFromMc: true, createdAt: now }],
    audit: [{ field: 'update', timestamp: now, newValue: 'Private details' }],
  });
  await add('At boundary', { statusLastUpdated: since });
  await add('Assigned today', { audit: [{ field: 'lender', timestamp: now }] });
  await add('Just received', { borrower: { name: 'Just received' }, createdAt: recent, status: 'New Lead', origin: 'agent' });
  await add('Transferred away', { lender: other, audit: [{ field: 'lender', previousValue: lender }] });
  await add('Deleted', { deletedAt: now, createdAt: recent });
  await add('Listing', { clientType: 'Seller', createdAt: recent });
  await add('Lost', { status: 'Lost' });
  await add('Terminated', { status: 'Terminated' });
  const data = await run();
  expect(data.referrals.map(row => row.borrower)).toEqual([
    'Assigned today', 'Recent', 'Just received', 'At boundary', 'Unchanged',
  ]);
  expect(data.referrals.map(row => row.changed)).toEqual([true, true, true, false, false]);
  expect(data.referrals[1]).toEqual({
    id: String(buyer), borrower: 'Recent', stage: 'Active Lead', closingDate: null, changed: true, updatedAt: recent,
    borrowerPhone: '720-555-0123', borrowerEmail: 'recent@example.com',
    notes: [{ content: 'New plan', createdAt: recent }, { content: 'Older plan', createdAt: old }],
    agent: { name: 'Jordan Agent', phone: '303-555-0102', email: 'jordan@example.com' },
  });
  expect(data.referrals[2]).toMatchObject({ stage: 'New Lead', agent: null, borrowerPhone: null, borrowerEmail: null });
  expect(data.referrals[4]).toMatchObject({
    updatedAt: old, notes: [], borrowerPhone: '970-555-0134', borrowerEmail: 'unchanged@example.com',
  });
  expect(JSON.stringify(data)).not.toContain('Private');
  expect(data.metrics).toEqual({ newReferrals: 1, newContracts: 0, closings: 0 });
  expect(await run()).toEqual(data);
  await Referral.collection.updateOne({ _id: buyer }, { $set: { lender: other } });
  expect((await run()).referrals.map(row => row.id)).not.toContain(String(buyer));
});

it('ignores inbound email notes when dating activity and keeps later updates on the same referral', async () => {
  const intake = { authorRole: 'system', authorName: 'Inbound Email Import', hiddenFromMc: false };
  await add('Original contact', {
    notes: [{ ...intake, content: 'Initial request from the MC', createdAt: recent }]
  });
  await add('Later update', {
    notes: [
      { ...intake, content: 'Original intake', createdAt: old },
      { authorRole: 'agent', authorName: 'Jordan', content: 'Tour confirmed', createdAt: recent },
      { ...intake, content: 'Check the loan number', createdAt: now }
    ]
  });
  await add('New referral', {
    createdAt: now, notes: [{ ...intake, content: 'New intake', createdAt: now }]
  });
  expect((await run()).referrals).toMatchObject([
    { borrower: 'New referral', updatedAt: now, changed: true, notes: [] },
    { borrower: 'Later update', updatedAt: recent, changed: true, notes: [{ content: 'Tour confirmed' }] },
    { borrower: 'Original contact', updatedAt: old, changed: false, notes: [] }
  ]);
});

it('retains authorship for shared notes without exposing IDs, login addresses or hidden authors', async () => {
  await add('Client', {
    notes: [
      { author: agent, authorRole: 'agent', authorName: ' Jordan Agent ', content: 'Showing arranged', createdAt: recent },
      { author: lender, authorRole: 'mc', authorName: 'Sofía Díaz', content: 'Called buyer', createdAt: since },
      { author: other, authorRole: 'admin', authorName: 'Casey O’Neill', content: 'Paired', createdAt: old },
      { authorRole: 'mortgage-consultant', authorName: 'staff@example.com', content: 'Follow up', createdAt: old },
      { authorRole: 'admin', authorName: String(other), content: 'Sent', createdAt: old },
      { authorRole: 'admin', authorName: 'Private Name', content: 'Private note', hiddenFromMc: true, createdAt: now },
    ]
  });
  const { referrals: [row] } = await run();
  expect(row.notes).toStrictEqual([
    { authorRole: 'agent', authorName: 'Jordan Agent', content: 'Showing arranged', createdAt: recent },
    { authorRole: 'mc', authorName: 'Sofía Díaz', content: 'Called buyer', createdAt: since },
    { authorRole: 'admin', authorName: 'Casey O’Neill', content: 'Paired', createdAt: old },
    { authorRole: 'mc', content: 'Follow up', createdAt: old },
    { authorRole: 'admin', content: 'Sent', createdAt: old },
  ]);
  expect(row.updatedAt).toEqual(recent);
});

it('excludes outside financing from the list and all metrics, even on mixed or reopened referrals', async () => {
  const fields = { createdAt: recent, notes: [{ content: 'Do not include', createdAt: now }] };
  await add('Outside', fields, [{ usedAfc: false }]);
  await add('Confirmed elsewhere', fields, [{ usedAfcAtClosing: false, status: 'paid', closingDate: recent }]);
  await add('Multiple active purchases', fields, [{}, { usedAfc: false }]);
  await add('Reopened outside deal', fields, [{ status: 'terminated', usedAfc: false }]);
  await add('Legacy purchase', { ...fields, dealSide: 'sell' }, [{ side: null, usedAfc: false }]);
  await add('Closing confirmed with AFC', { createdAt: recent, status: 'Closed' }, [
    { usedAfc: false, usedAfcAtClosing: true, status: 'closed', closingDate: recent },
  ]);
  await add('Undecided');
  const result = await run();
  expect(result.referrals.map(row => row.borrower)).toEqual(['Undecided']);
  expect(result.metrics).toEqual({ newReferrals: 1, newContracts: 1, closings: 1 });
  expect(JSON.stringify(result)).not.toContain('Do not include');
});

it('keeps a reopened purchase out when its old closing answer conflicts with outside financing', async () => {
  const fields = { createdAt: recent, notes: [{ content: 'Private purchase update', createdAt: now }] };
  await add('Switched away after reopening', fields, [{ usedAfc: false, usedAfcAtClosing: true }]);
  await add('Previously closed elsewhere', fields, [{ usedAfc: true, usedAfcAtClosing: false }]);
  expect(await run()).toEqual({ referrals: [], metrics: { newReferrals: 0, newContracts: 0, closings: 0 } });
});

it('allows an explicitly new AFC contract after termination with only its own recent notes', async () => {
  await add('Re-contracted', {
    notes: [
      { content: 'Previous financing', createdAt: since },
      { content: 'No reliable date' },
      { content: 'Inspection scheduled', createdAt: now },
    ],
  }, [
    { status: 'terminated', usedAfc: false, underContractDate: old, terminatedAt: since },
    { status: 'past_inspection', usedAfc: true, underContractDate: recent },
  ]);
  const result = await run(false);
  expect(result.metrics).toBeNull();
  expect(result.referrals[0]).toMatchObject({ stage: 'Past Inspection', changed: true, updatedAt: now });
  expect(result.referrals[0].notes).toEqual([{ createdAt: now, content: 'Inspection scheduled' }]);
  await Payment.collection.updateOne({ status: 'past_inspection' }, { $set: { status: 'closed', closingDate: now } });
  expect(await run()).toEqual({ referrals: [], metrics: { newReferrals: 0, newContracts: 1, closings: 1 } });
});

it('surfaces deal milestones without promoting a later private note, activity text, or fee edit', async () => {
  const referralId = await add('Borrower', { status: 'Under Contract' }, [
    { status: 'past_appraisal', underContractDate: old, updatedAt: now },
  ]);
  await Activity.collection.insertMany([
    { referralId, channel: 'status', createdAt: recent, content: 'Internal status event' },
    { referralId, channel: 'note', createdAt: now, content: 'Private note' },
    { referralId, channel: 'update', createdAt: now, content: 'Private fee details' },
  ]);
  const result = await run();
  expect(result.referrals[0]).toMatchObject({ stage: 'Past Appraisal', updatedAt: recent, changed: true, notes: [] });
  expect(JSON.stringify(result)).not.toMatch(/Internal|Private/);
});

it('keeps the buyer stage, agent and closing day independent of a concurrent sale', async () => {
  const both = {
    clientType: 'Both', status: 'Closed', buyStatus: 'Paired', dealSide: 'sell', assignedAgent: other,
    sellSideAgent: other, statusLastUpdated: now,
  };
  const sale = { side: 'sell', status: 'paid', usedAfc: false, agentId: other, closingDate: recent };
  await add('Buyer', both, [sale, {
    agentId: agent, status: 'clear_to_close', underContractDate: old, closingDate: new Date('2026-12-18T00:00:00Z'),
    closingDatePushbacks: [{ timestamp: recent }],
  }]);
  await add('No buyer agent', both, [sale]);
  await add('Buyer lost', { ...both, buyStatus: 'Lost' }, [sale]);
  const result = await run();
  expect(result.referrals).toHaveLength(2);
  expect(result.referrals[0]).toMatchObject({
    stage: 'Clear to Close', closingDate: new Date('2026-12-18T07:00:00Z'), agent: { name: 'Jordan Agent' },
    changed: true, updatedAt: recent,
  });
  expect(result.referrals[1]).toMatchObject({ stage: 'Paired', agent: null, changed: false, updatedAt: old });
  expect(result.metrics).toEqual({ newReferrals: 0, newContracts: 0, closings: 0 });
});

it('uses Mountain month-to-date windows, counts one contract per referral, and counts closings by closing day', async () => {
  const monthStart = new Date('2026-12-01T07:00:00Z');
  const priorMonth = new Date('2026-12-01T06:59:59Z');
  await add('Before month start', { createdAt: priorMonth });
  await add('At month start', { createdAt: monthStart }, [{ underContractDate: monthStart }, {}]);
  await add('Historical import', { createdAt: recent, referralDate: old }, [{ status: 'terminated' }]);
  await add('Closed deals', { status: 'Closed' }, [
    { status: 'closed', closingDate: new Date('2026-12-01T00:00:00Z'), underContractDate: old },
    { status: 'payment_sent', closingDate: recent, underContractDate: old },
    { status: 'paid', closingDate: priorMonth, paidDate: recent, underContractDate: old },
    { status: 'paid', closingDate: null, paidDate: recent, underContractDate: old },
    { status: 'paid', closingDate: new Date('2026-12-15T00:00:00Z'), underContractDate: old },
  ]);
  const result = await run();
  expect(result.metrics).toEqual({ newReferrals: 1, newContracts: 1, closings: 2 });
  expect(result.referrals.map(row => row.borrower)).not.toContain('Closed deals');
});

it('can report the previous full Mountain month while keeping current open buyers and their updates', async () => {
  const first = new Date('2026-11-01T06:00:00Z');
  const last = new Date('2026-12-01T06:59:59Z');
  await add('October', { createdAt: new Date(first.getTime() - 1) });
  await add('November', { createdAt: first, status: 'Closed' }, [
    { status: 'closed', underContractDate: first, closingDate: last },
  ]);
  await add('November through today', { createdAt: last, notes: [{ content: 'Current details', createdAt: recent }] });
  await add('December', { createdAt: recent, status: 'Closed' }, [
    { status: 'paid', underContractDate: recent, closingDate: recent },
  ]);
  const result = await loadMcReferralReportData({
    mcId: String(lender), now, since, includeMetrics: true, previousMonth: true,
  });
  expect(result.metrics).toEqual({ newReferrals: 2, newContracts: 1, closings: 1 });
  expect(result.referrals).toHaveLength(2);
  expect(result.referrals[0]).toMatchObject({
    borrower: 'November through today', changed: true, updatedAt: recent, notes: [{ content: 'Current details' }],
  });
});
