import { NextResponse } from 'next/server';
import { z } from 'zod';

import { Types } from 'mongoose';

import { connectMongo } from '@/lib/mongoose';
import { getCurrentSession } from '@/lib/auth';
import { Referral } from '@/models/referral';
import { Agent } from '@/models/agent';
import { Payment } from '@/models/payment';
import { openAIChatOptions } from '@/lib/openai-chat';
import { canManageReferral } from '@/lib/rbac';
import { resolvePaymentAgentIdForMetrics } from '@/lib/server/agent-metrics';
import { computeCohortCloseRate } from '@/lib/server/dashboard-math';
import { expandZipCodesBy25Miles } from '@/utils/location';

interface Params {
  params: { id: string };
}

type CandidateAgent = {
  _id: Types.ObjectId | string;
  name: string;
  zipCoverage?: string[] | null;
  coverageLocations?: string[] | null;
  specialties?: string[] | null;
  languages?: string[] | null;
  ahaDesignation?: string | null;
  closingRatePercentage?: number | null;
  npsScore?: number | null;
};

const CLOSED_DEAL_STATUSES = ['closed', 'payment_sent', 'paid'] as const;

type Assignment = {
  assignedAgent?: Types.ObjectId | null;
  buySideAgent?: Types.ObjectId | null;
  sellSideAgent?: Types.ObjectId | null;
};

type Closing = {
  referralId: Types.ObjectId;
  agentId?: Types.ObjectId | null;
  side?: 'buy' | 'sell' | null;
  contractPriceCents?: number | null;
  referral: Assignment & {
    clientType?: string;
    closedPriceCents?: number | null;
    estPurchasePriceCents?: number | null;
  };
};

async function candidateHistory(candidateIds: Types.ObjectId[]) {
  const stats = new Map(candidateIds.map(id => [String(id), {
    referrals: new Set<string>(), closed: new Set<string>(), volumeCents: 0, pricedDeals: 0,
  }]));
  if (!candidateIds.length) return stats;

  const [referrals, closings] = await Promise.all([
    Referral.find({
      deletedAt: null,
      $or: [
        { assignedAgent: { $in: candidateIds } },
        { buySideAgent: { $in: candidateIds } },
        { sellSideAgent: { $in: candidateIds } },
      ],
    }).select('assignedAgent buySideAgent sellSideAgent').lean<(Assignment & { _id: Types.ObjectId })[]>(),
    Payment.aggregate<Closing>([
      { $match: {
        status: { $in: CLOSED_DEAL_STATUSES },
        agentId: { $in: [...candidateIds, null] },
        agentAttribution: { $ne: 'OUTSIDE_AGENT' },
        usedAssignedAgent: { $ne: false },
      } },
      { $lookup: { from: 'referrals', localField: 'referralId', foreignField: '_id', as: 'referral' } },
      { $unwind: '$referral' },
      { $match: {
        'referral.deletedAt': null,
        $or: [
          { agentId: { $in: candidateIds } },
          { 'referral.assignedAgent': { $in: candidateIds } },
          { 'referral.buySideAgent': { $in: candidateIds } },
          { 'referral.sellSideAgent': { $in: candidateIds } },
        ],
      } },
      { $project: {
        referralId: 1, agentId: 1, side: 1, contractPriceCents: 1,
        'referral.assignedAgent': 1, 'referral.buySideAgent': 1, 'referral.sellSideAgent': 1,
        'referral.clientType': 1, 'referral.closedPriceCents': 1, 'referral.estPurchasePriceCents': 1,
      } },
    ]),
  ]);

  for (const referral of referrals) {
    for (const id of [referral.assignedAgent, referral.buySideAgent, referral.sellSideAgent]) {
      if (id) stats.get(String(id))?.referrals.add(String(referral._id));
    }
  }

  for (const payment of closings) {
    const { referral } = payment;
    const side = payment.side ??
      (referral.clientType === 'Seller' ? 'sell' : referral.clientType === 'Buyer' ? 'buy' : null);
    const id = resolvePaymentAgentIdForMetrics({ ...payment, side });
    const agent = id ? stats.get(id) : undefined;
    if (!agent) continue;

    // Count each referral once, even if it changed hands or the same agent closed both sides.
    agent.referrals.add(String(payment.referralId));
    agent.closed.add(String(payment.referralId));

    // Average actual deals. A shared referral price cannot identify which side closed.
    const prices = referral.clientType === 'Both'
      ? [payment.contractPriceCents]
      : [payment.contractPriceCents, referral.closedPriceCents, referral.estPurchasePriceCents];
    const price = prices.find(value => value != null && value > 0);
    if (price) {
      agent.volumeCents += price;
      agent.pricedDeals++;
    }
  }
  return stats;
}

const normalizeAgentId = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value instanceof Types.ObjectId) return value.toString();
  if (value && typeof value === 'object' && '_id' in value) {
    const inner = (value as { _id?: unknown })._id;
    if (typeof inner === 'string') return inner;
    if (inner instanceof Types.ObjectId) return inner.toString();
  }
  return String(value);
};

const toObjectId = (value: unknown): Types.ObjectId | null => {
  if (value instanceof Types.ObjectId) return value;
  if (typeof value === 'string' && Types.ObjectId.isValid(value)) {
    return new Types.ObjectId(value);
  }
  if (value && typeof value === 'object' && '_id' in value) {
    const inner = (value as { _id?: unknown })._id;
    if (inner instanceof Types.ObjectId) return inner;
    if (typeof inner === 'string' && Types.ObjectId.isValid(inner)) {
      return new Types.ObjectId(inner);
    }
  }
  return null;
};

export async function GET(request: Request, { params }: Params) {
  const session = await getCurrentSession();
  if (!session) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: 'OpenAI is not configured for suggestions.' }, { status: 503 });
  }

  await connectMongo();

  const referral = await Referral.findById(params.id)
    .populate('assignedAgent', 'userId')
    .populate('buySideAgent', 'userId')
    .populate('sellSideAgent', 'userId')
    .populate('lender', 'userId')
    .select(
      'assignedAgent buySideAgent sellSideAgent lender org lookingInZip lookingInZips deletedAt preApprovalAmountCents'
    );

  if (!referral || referral.deletedAt) {
    return new NextResponse('Not found', { status: 404 });
  }

  const canManage = canManageReferral(session, {
    assignedAgent: referral.assignedAgent,
    buySideAgent: referral.buySideAgent,
    sellSideAgent: referral.sellSideAgent,
    lender: referral.lender,
    org: referral.org,
  });

  if (!canManage) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const url = new URL(request.url);
  const previouslySuggested = url.searchParams
    .getAll('exclude')
    .map((value) => value.trim())
    .filter(Boolean);

  const excludedAgentIds = [
    referral.assignedAgent,
    referral.buySideAgent,
    referral.sellSideAgent,
    ...previouslySuggested,
  ]
    .map((value) => toObjectId(value))
    .filter((value): value is Types.ObjectId => Boolean(value));

  const targetZips = Array.from(
    new Set(
      [referral.lookingInZip, ...(Array.isArray(referral.lookingInZips) ? referral.lookingInZips : [])]
        .filter((zip): zip is string => typeof zip === 'string' && /^\d{5}$/u.test(zip.trim()))
        .map((zip) => zip.trim())
    )
  );

  if (targetZips.length === 0) {
    return NextResponse.json({ error: 'No valid ZIP codes found for this referral.' }, { status: 400 });
  }

  // Expand ZIP codes by 25 miles
  const expandedZips = await expandZipCodesBy25Miles(targetZips);

  const candidateAgents = await Agent.find<CandidateAgent>({
    active: true,
    zipCoverage: { $in: expandedZips },
    ...(excludedAgentIds.length ? { _id: { $nin: excludedAgentIds } } : {}),
  })
    .select('_id name coverageLocations zipCoverage specialties languages ahaDesignation closingRatePercentage npsScore')
    .limit(50)
    .lean();

  if (candidateAgents.length === 0) {
    const message = previouslySuggested.length
      ? 'All matching agents have already been suggested.'
      : 'No active agents cover these ZIP codes yet.';

    return NextResponse.json({ error: message }, { status: 404 });
  }

  const candidateIds = candidateAgents
    .map((agent) => normalizeAgentId(agent._id))
    .filter((value) => Types.ObjectId.isValid(value))
    .map((value) => new Types.ObjectId(value));

  const history = await candidateHistory(candidateIds);
  const agentSummaries = candidateAgents.map((agent) => {
    const id = normalizeAgentId(agent._id);
    const stats = history.get(id);
    return {
      id,
      name: agent.name,
      zipCoverage: Array.isArray(agent.zipCoverage) ? agent.zipCoverage : [],
      coverageLocations: Array.isArray(agent.coverageLocations) ? agent.coverageLocations : [],
      specialties: Array.isArray(agent.specialties) ? agent.specialties : [],
      languages: Array.isArray(agent.languages) ? agent.languages : [],
      ahaDesignation: agent.ahaDesignation ?? null,
      closeRate: stats?.referrals.size
        ? computeCohortCloseRate(stats.closed.size, stats.referrals.size)
        : agent.closingRatePercentage ?? 0,
      npsScore: agent.npsScore ?? 0,
      averageClosedPriceCents: stats?.pricedDeals ? stats.volumeCents / stats.pricedDeals : 0,
    };
  });

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      ...openAIChatOptions(),
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'agent_suggestion',
          schema: {
            type: 'object',
            properties: {
              rankedAgents: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    agentId: { type: 'string' },
                    reason: { type: 'string' },
                  },
                  required: ['agentId'],
                  additionalProperties: false,
                },
                minItems: 1,
              },
            },
            required: ['rankedAgents'],
            additionalProperties: false,
          },
        },
      },
      messages: [
        {
          role: 'system',
          content:
            'You are an assistant that recommends real estate agents based on coverage and performance. Return all provided agents sorted best to worst, preferring coverage matches across the referral ZIP codes, higher close rates, higher NPS scores, and average closed prices closest to the borrower\'s pre-approval amount. Do not repeat or omit agents—rank them all in descending order of fit.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            lookingInZips: targetZips,
            preApprovalAmountCents: referral.preApprovalAmountCents ?? null,
            agents: agentSummaries,
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    console.error('Agent suggestion OpenAI error', payload);
    return NextResponse.json({ error: 'Unable to suggest an agent right now.' }, { status: response.status });
  }

  const completion = await response.json();
  const content = completion.choices?.[0]?.message?.content;

  let rankedAgents: Array<{ agentId: string; reason?: string }> = [];

  if (content) {
    let parsedContent: unknown = null;
    try {
      parsedContent = JSON.parse(content);
    } catch (error) {
      console.error('Agent suggestion parse error', error);
    }
    const parsed = z
      .object({
        rankedAgents: z
          .array(
            z.object({
              agentId: z.string(),
              reason: z.string().optional(),
            })
          )
          .min(1),
      })
      .safeParse(parsedContent);

    if (parsed.success) {
      rankedAgents = parsed.data.rankedAgents;
    }
  }

  const excludedIds = new Set(previouslySuggested.map((value) => normalizeAgentId(value)));

  let suggestedAgent = agentSummaries.find((agent) => !excludedIds.has(agent.id));
  let suggestionReason: string | null = null;

  for (const entry of rankedAgents) {
    const match = agentSummaries.find((agent) => agent.id === entry.agentId);
    if (match && !excludedIds.has(match.id)) {
      suggestedAgent = match;
      suggestionReason = entry.reason ?? null;
      break;
    }
  }

  if (!suggestedAgent) {
    return NextResponse.json({ error: 'All matching agents have already been suggested.' }, { status: 404 });
  }

  return NextResponse.json({
    agentId: suggestedAgent.id,
    name: suggestedAgent.name,
    reason: suggestionReason ?? 'Matched by coverage area and ZIP code proximity.',
  });
}
