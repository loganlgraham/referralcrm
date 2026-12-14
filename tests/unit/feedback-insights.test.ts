/** @jest-environment node */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/admin/feedback/route';
import { getCurrentSession } from '@/lib/auth';
import { NPSToken } from '@/models/nps-token';
import { Referral } from '@/models/referral';
import {
  individualInsights,
  programInsights,
  relationshipInsights,
  type FeedbackResponse,
} from '@/lib/feedback-insights';
import { feedbackWindow, toFeedbackResponse } from '@/lib/server/feedback-report';
import { readFindings } from '@/lib/server/feedback-review';

jest.mock('@/lib/auth', () => ({ getCurrentSession: jest.fn() }));
jest.mock('@/lib/mongoose', () => ({ connectMongo: jest.fn() }));
jest.mock('@/models/nps-token', () => ({ NPSToken: { find: jest.fn() } }));
jest.mock('@/models/referral', () => ({ Referral: { aggregate: jest.fn() } }));
jest.mock('@/models/agent', () => ({ Agent: { find: jest.fn() } }));

const client: FeedbackResponse = {
  id: 'client',
  referralId: 'ref1',
  dealId: 'a',
  role: 'client',
  submittedAt: '2026-01-10T12:00:00.000Z',
  respondent: 'Client',
  agent: { id: 'agent', name: 'Sarah' },
  mc: { id: 'mc', name: 'Chris' },
  agentScore: 10,
  mcScore: null,
  companyScore: null,
  willingness: null,
  feedback: 'Chris was excellent but the introduction was delayed.',
};
const agent: FeedbackResponse = {
  ...client,
  role: 'agent',
  id: 'agent',
  agentScore: null,
  mcScore: 9,
  willingness: 'yes',
  feedback: 'The handoff was late.',
};
const mc: FeedbackResponse = {
  ...client,
  role: 'mc',
  id: 'mc',
  agentScore: 9,
  mcScore: null,
  willingness: 'yes',
  feedback: 'Great teamwork.',
};

describe('Feedback & Insights', () => {
  it('counts written deals once per concern and compares rates against the prior window', () => {
    const report = programInsights(
      [
        client,
        agent,
        mc,
        { ...client, dealId: 'b', feedback: 'Fast replies.' },
        { ...client, dealId: 'c', feedback: '' },
      ],
      [{ ...client, dealId: 'prior' }],
    );
    expect(report.written).toBe(2);
    expect(report.previousWritten).toBe(1);
    expect(report.themes).toContainEqual(
      expect.objectContaining({ name: 'First contact', concern: 1, change: -50 }),
    );
    expect(report.themes).toContainEqual(
      expect.objectContaining({ name: 'Teamwork', praise: 1, concern: 0 }),
    );
    expect(report.themes).toContainEqual(expect.objectContaining({ name: 'Other', praise: 1 }));
    expect(programInsights([client], []).themes[0].change).toBeNull();
  });

  it('keeps the client and partner populations separate, ignoring skipped ratings and preserving zero', () => {
    const result = individualInsights([client, agent, { ...mc, agentScore: 0 }]);
    expect(result[0]).toMatchObject({
      role: 'agent',
      client: 100,
      partner: -100,
      overall: 40,
      clientCount: 1,
      partnerCount: 1,
    });
    expect(result[1]).toMatchObject({
      role: 'mc',
      client: null,
      partner: 100,
      overall: 100,
      clientCount: 0,
      partnerCount: 1,
    });
  });

  it('reserves outreach for mutual enthusiasm with no earlier introductions to any MC', () => {
    const rows = [client, agent, mc];
    expect(relationshipInsights(rows, [])[0]).toMatchObject({
      status: 'Reach out',
      deals: 1,
      fromAgent: 9,
      fromMc: 9,
    });
    expect(relationshipInsights([agent, client], [])[0].status).toBe('Awaiting both ratings');
    expect(relationshipInsights(rows, [{ agentId: 'agent', mcId: 'other', count: 2 }])[0]).toMatchObject({
      status: 'Developing',
      paired: 0,
      total: 2,
    });
    expect(relationshipInsights(rows, [{ agentId: 'agent', mcId: 'mc', count: 2 }])[0]).toMatchObject({
      status: 'Established',
      paired: 2,
      total: 2,
    });
    expect(
      relationshipInsights([...rows, { ...agent, submittedAt: '2026-03-01', willingness: 'no' }], [])[0]
        .status,
    ).toBe('Review feedback');
  });

  it('separates the legacy brand question from ratings of MCs', () => {
    const row = {
      _id: new Types.ObjectId(),
      referralId: new Types.ObjectId(),
      targetId: new Types.ObjectId(),
      score: 0,
      recipientName: 'R',
      submitted: true,
      createdAt: new Date(),
    };
    const historical = toFeedbackResponse({ ...row, type: 'lender' }, new Map());
    expect(historical).toMatchObject({ companyScore: 0, mc: null, mcScore: null, role: 'agent' });
    expect(individualInsights([historical])).toEqual([]);
    const legacyAgent = toFeedbackResponse(
      { ...row, type: 'agent' },
      new Map([[String(row.targetId), 'Agent A']]),
    );
    expect(legacyAgent).toMatchObject({ agentScore: 0, agent: { name: 'Agent A' }, role: 'client' });
  });

  it('uses Mountain Time date boundaries across the spring clock change', () => {
    const window = feedbackWindow('30', new Date('2026-04-08T03:00Z'));
    expect(window.start?.toISOString()).toBe('2026-03-09T06:00:00.000Z');
    expect(window.previous?.toISOString()).toBe('2026-02-07T07:00:00.000Z');
  });

  it('discards unsupported AI citations and keeps evidence references distinct', () => {
    const finding = {
      theme: 'Timing',
      observation: 'Late introduction',
      nextStep: 'Call sooner',
      measure: 'Measure wait time',
      sources: [0, 0],
    };
    const result = readFindings(JSON.stringify({ findings: [finding, { ...finding, sources: [999] }] }), [
      client,
    ]);
    expect(result).toEqual([{ ...finding, sources: ['client'] }]);
  });
});

describe('admin feedback API', () => {
  const request = (params = '') => new NextRequest('http://localhost/api/admin/feedback' + params);
  const session = getCurrentSession as jest.Mock;
  const find = NPSToken.find as jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks();
    session.mockReturnValue(Promise.resolve({ user: { role: 'admin' } }));
  });
  it('checks admin access before looking up any data', async () => {
    session.mockReturnValue(Promise.resolve(null));
    expect((await GET(request())).status).toBe(401);
    session.mockReturnValue(Promise.resolve({ user: { role: 'mc' } }));
    expect((await GET(request())).status).toBe(403);
    expect((await POST(request())).status).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });
  it('does not call AI in tests or accept malformed identifiers', async () => {
    expect((await POST(request())).status).toBe(503);
    expect((await GET(request('?agentId=unknown'))).status).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });
  it('keeps unsuccessful cases separate and only returns selected response fields', async () => {
    const row = {
      _id: new Types.ObjectId(),
      referralId: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      mcId: new Types.ObjectId(),
      agentName: 'A',
      mcName: 'M',
      agentScore: 9,
      mcScore: 10,
      recipientRole: 'client',
      recipientName: 'Client',
      recipientEmail: 'secret@example.com',
      token: 'secret',
      type: 'survey',
      submitted: true,
      submittedAt: new Date(),
      createdAt: new Date(),
      sentAt: new Date(),
      feedback: 'Good.',
    };
    find.mockReturnValue({
      select: () => ({ sort: () => ({ lean: () => [row, { ...row, submitted: false }] }) }),
    });
    const response = await GET(request('?outcome=unsuccessful'));
    expect(response.headers.get('cache-control')).toContain('no-store');
    const data = await response.json();
    expect(data).toMatchObject({ sent: 2, returned: 1, people: [], relationships: [], aiEnabled: false });
    expect(data.responses).toHaveLength(1);
    expect(data.responses[0].feedback).toBe('Good.');
    expect(JSON.stringify(data)).not.toContain('secret');
    expect(Referral.aggregate).not.toHaveBeenCalled();
    expect(find).toHaveBeenCalledWith({ $and: expect.arrayContaining([{ outcome: 'unsuccessful' }]) });
  });
});
